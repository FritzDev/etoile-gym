import { readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  cleanErrorKind,
  cleanRoutePath,
  createDailyErrorReportCap,
  createErrorReportLimiter,
  errorReportFingerprint,
  holdsPrivateShape,
  isErrorClientIntegration,
  isServerReportedBoundaryError,
  type RawErrorEvent,
  routeSegments,
  scrubErrorEvent,
} from "@/lib/core/error-report";

// The four shapes an error can carry (docs/DECISIONS.md, 025): a session
// token, an activation link, an email and a connection string. All are
// invented; none is a real value. The token repeats a short pattern, so no
// scanner mistakes it for a secret (it is not one).
const fakeSessionToken = "a1B2c3D4".repeat(5);
const fakeActivationUrl = `https://portal.example.com/activate#${fakeSessionToken}`;
const fakeEmail = "camille-exemple@example.com";
const fakeConnectionString =
  "postgresql://app:do-not-print@db-pooler.example.com/etoile_gym";

// An error whose message holds every private shape at once.
function dirtyErrorEvent(): RawErrorEvent {
  return {
    event_id: "4f0f0e6f0e5b4b1c9c2d3e4f",
    timestamp: 1765000000.123,
    platform: "javascript",
    environment: "production",
    sdk: { name: "sentry.javascript.nextjs", version: "11.27.0" },
    level: "error",
    exception: {
      values: [
        {
          type: "TypeError",
          value: `Cannot read properties of undefined (reading 'name') for ${fakeEmail} with ${fakeConnectionString} at ${fakeActivationUrl}`,
          stacktrace: {
            frames: [
              {
                filename:
                  "https://portal.example.com/_next/static/chunks/main.js",
                function: "Object.callback",
                lineno: 1,
                colno: 234,
              },
            ],
          },
        },
      ],
    },
    message: `user ${fakeEmail} signed in with ${fakeSessionToken}`,
    request: {
      url: `${fakeActivationUrl}?after=${fakeSessionToken}`,
      method: "GET",
      headers: { cookie: `session=${fakeSessionToken}` },
    },
    contexts: {
      nextjs: {
        router_path: "/portal/catalogue/[id]",
        route_type: "render",
      },
    },
    breadcrumbs: [
      { message: `POST ${fakeActivationUrl}` },
      { message: fakeConnectionString },
    ],
    extra: { email: fakeEmail, dsn: fakeConnectionString },
    user: { email: fakeEmail, ip_address: "192.0.2.1" },
    transaction: "GET /portal/catalogue/[id]",
  };
}

// Everything that would be sent, as one string, as Sentry would send it.
function sentText(event: object) {
  return JSON.stringify(event);
}

describe("cleanRoutePath", () => {
  test("keeps a plain route", () => {
    expect(cleanRoutePath("/portal/catalogue")).toBe("/portal/catalogue");
  });

  test("keeps a route pattern", () => {
    expect(cleanRoutePath("/portal/catalogue/[id]")).toBe(
      "/portal/catalogue/[id]",
    );
  });

  // The activation token lives in the fragment (docs/DECISIONS.md, 025), and a
  // query string can carry values: neither is ever reported.
  test("drops the query string and the fragment", () => {
    expect(cleanRoutePath(`/activate?after=x#${fakeSessionToken}`)).toBe(
      "/activate",
    );
  });

  test.each([
    "not a route",
    "portal/catalogue",
    "/portal catalogue",
    "https://portal.example.com/activate",
  ])("refuses %j", (value) => {
    expect(cleanRoutePath(value)).toBeUndefined();
  });

  test("refuses a route that is not a string", () => {
    expect(cleanRoutePath(42)).toBeUndefined();
    expect(cleanRoutePath(undefined)).toBeUndefined();
  });
});

describe("cleanErrorKind", () => {
  test.each([
    "TypeError",
    "Error",
    "PrismaClientKnownRequestError",
    "NEXT_NOT_FOUND",
  ])("keeps %s", (value) => {
    expect(cleanErrorKind(value)).toBe(value);
  });

  test.each([
    fakeSessionToken,
    fakeActivationUrl,
    fakeConnectionString,
    `Erreur pour ${fakeEmail}`,
    "",
  ])("drops %j", (value) => {
    expect(cleanErrorKind(value)).toBeUndefined();
  });
});

describe("holdsPrivateShape", () => {
  test.each([
    fakeEmail,
    fakeConnectionString,
    "https://user:password@host.example.com",
  ])("recognises %j", (value) => {
    expect(holdsPrivateShape(value)).toBe(true);
  });

  test.each([
    "https://portal.example.com/portal/catalogue",
    fakeActivationUrl,
    "webpack://@prisma/client/runtime/library.js",
    "/vercel/path0/src/lib/core/db.ts",
  ])(
    "leaves %j alone: the fragment and query are stripped elsewhere",
    (value) => {
      expect(holdsPrivateShape(value)).toBe(false);
    },
  );
});

describe("scrubErrorEvent", () => {
  test("keeps the kind of error, the route and the stack, and drops the message", () => {
    const scrubbed = scrubErrorEvent(dirtyErrorEvent());

    expect(scrubbed).toEqual({
      event_id: "4f0f0e6f0e5b4b1c9c2d3e4f",
      timestamp: 1765000000.123,
      platform: "javascript",
      environment: "production",
      sdk: { name: "sentry.javascript.nextjs", version: "11.27.0" },
      level: "error",
      exception: {
        values: [
          {
            type: "TypeError",
            stacktrace: {
              frames: [
                {
                  filename:
                    "https://portal.example.com/_next/static/chunks/main.js",
                  function: "Object.callback",
                  lineno: 1,
                  colno: 234,
                  in_app: undefined,
                },
              ],
            },
          },
        ],
      },
      tags: {
        route: "/portal/catalogue/[id]",
        route_pattern: "/portal/catalogue/[id]",
        route_type: "render",
      },
      transaction: "/portal/catalogue/[id]",
    });
  });

  test("never sends the private shapes the error carried", () => {
    const text = sentText(scrubErrorEvent(dirtyErrorEvent()) ?? {});

    expect(text).not.toContain(fakeSessionToken);
    expect(text).not.toContain("do-not-print");
    expect(text).not.toContain(fakeEmail);
    expect(text).not.toContain(fakeConnectionString);
    expect(text).not.toContain("activate#");
    expect(text).not.toContain("cookie");
    expect(text).not.toContain("192.0.2.1");
  });

  // The message is where every private shape sat: it is dropped whole, not
  // cleaned.
  test("keeps no exception message at all", () => {
    const scrubbed = scrubErrorEvent(dirtyErrorEvent());

    expect(scrubbed?.exception.values[0]).not.toHaveProperty("value");
    expect(scrubbed).not.toHaveProperty("message");
    expect(scrubbed).not.toHaveProperty("request");
    expect(scrubbed).not.toHaveProperty("user");
    expect(scrubbed).not.toHaveProperty("breadcrumbs");
    expect(scrubbed).not.toHaveProperty("extra");
    expect(scrubbed).not.toHaveProperty("contexts");
  });

  test("takes the route from the request URL when there is no context", () => {
    const event = dirtyErrorEvent();
    delete (event as { contexts?: unknown }).contexts;
    delete (event as { transaction?: unknown }).transaction;

    expect(scrubErrorEvent(event)?.tags.route).toBe("/activate");
  });

  test("reports without a route when none can be read", () => {
    const event = dirtyErrorEvent();
    delete (event as { contexts?: unknown }).contexts;
    delete (event as { transaction?: unknown }).transaction;
    delete (event as { request?: unknown }).request;

    const scrubbed = scrubErrorEvent(event);
    expect(scrubbed).not.toBeNull();
    expect(scrubbed?.tags.route).toBeUndefined();
  });

  test("drops an event with no exception: a message or a log is not an error", () => {
    const event = dirtyErrorEvent();
    delete (event as { exception?: unknown }).exception;

    expect(scrubErrorEvent(event)).toBeNull();
  });

  test.each([
    "a thrown string is not an error kind",
    fakeSessionToken,
    fakeConnectionString,
  ])("drops the event when the error kind cannot be cleaned: %s", (value) => {
    const event = dirtyErrorEvent();
    (event.exception as { values: { type?: unknown }[] }).values[0].type =
      value;

    expect(scrubErrorEvent(event)).toBeNull();
  });

  test("drops the whole stack when one frame cannot be cleaned", () => {
    const event = dirtyErrorEvent();
    (
      event.exception as { values: { stacktrace?: unknown }[] }
    ).values[0].stacktrace = {
      frames: [
        {
          filename: "/vercel/path0/src/lib/core/db.ts",
          function: `connect(${fakeConnectionString})`,
          lineno: 12,
        },
        {
          filename: "https://portal.example.com/_next/static/chunks/main.js",
          function: "Object.callback",
          lineno: 1,
        },
      ],
    };

    expect(scrubErrorEvent(event)?.exception.values[0]).toEqual({
      type: "TypeError",
    });
  });

  test("keeps the stack when every frame is clean", () => {
    const scrubbed = scrubErrorEvent(dirtyErrorEvent());

    expect(scrubbed?.exception.values[0].stacktrace?.frames).toHaveLength(1);
  });

  // The server's own frames, from this worktree's build: Turbopack names
  // its chunks with brackets, pnpm writes package versions into paths
  // (`next@16.5` is not an email address), and V8 names an unknown frame
  // `<anonymous>`. None of them holds user data, so none drops the stack.
  test("keeps a server stack of Turbopack chunks, a pnpm path and <anonymous>", () => {
    const event = dirtyErrorEvent();
    (
      event.exception as { values: { stacktrace?: unknown }[] }
    ).values[0].stacktrace = {
      frames: [
        {
          filename:
            "/vercel/path0/.next/server/chunks/ssr/[root-of-the-server]__049lth-04jh1z._.js",
          function: "Object.callback",
          lineno: 1,
        },
        {
          filename:
            "/vercel/path0/.next/server/chunks/ssr/1oeh_server_app_portal_manage_catalogue_[id]_page_actions_mjs_0p0a-j35lb-uv._.js",
          function: "createServerReference",
          lineno: 42,
        },
        {
          filename:
            "node_modules/.pnpm/next@16.5.2_react@19.3.1/node_modules/next/dist/server/base-server.js",
          function: "renderToReadableStream",
          lineno: 12,
        },
        {
          filename: "<anonymous>",
          function: "<anonymous>",
          lineno: 3,
        },
      ],
    };

    const scrubbed = scrubErrorEvent(event);
    expect(scrubbed?.exception.values[0].stacktrace?.frames).toHaveLength(4);
    expect(sentText(scrubbed ?? {})).not.toContain("do-not-print");
  });

  // The names the Sentry SDK and V8 really write (docs/lessons-learned.md,
  // L74). One refused frame drops the whole stack, so each is tried alone.
  test.each([
    ["a function with no name", "/var/task/server.js", "?"],
    ["an aliased method", "/var/task/server.js", "Object.run [as callback]"],
    ["a private method", "/var/task/server.js", "Store.#read"],
    [
      "a chunk of a route group",
      "/var/task/.next/server/chunks/ssr/src_app_(auth)_sign-in_sign-in-form_tsx_1f22pyx4qtkte._.js",
      "SignInForm",
    ],
  ])("keeps the stack of %s", (_label, filename, name) => {
    const frame = { filename, function: name, lineno: 1 };

    expect(
      scrubErrorEvent({
        exception: {
          values: [{ type: "TypeError", stacktrace: { frames: [frame] } }],
        },
      })?.exception.values[0].stacktrace?.frames,
    ).toEqual([frame]);
  });

  test.each([
    `load?token=${fakeSessionToken}`,
    `open#${fakeSessionToken}`,
    "what?",
  ])("still drops a stack whose function name is not a name: %#", (name) => {
    expect(
      scrubErrorEvent({
        exception: {
          values: [
            {
              type: "TypeError",
              stacktrace: { frames: [{ filename: "/a.js", function: name }] },
            },
          ],
        },
      })?.exception.values[0],
    ).toEqual({ type: "TypeError" });
  });

  test("still drops a frame whose file name is a connection URL", () => {
    const event = dirtyErrorEvent();
    (
      event.exception as { values: { stacktrace?: unknown }[] }
    ).values[0].stacktrace = {
      frames: [
        {
          filename: `${fakeConnectionString}/query.js`,
          function: "Object.callback",
          lineno: 1,
        },
      ],
    };

    expect(scrubErrorEvent(event)?.exception.values[0]).toEqual({
      type: "TypeError",
    });
  });

  // The browser's page path names the row that was open; the report keeps
  // the route pattern's placeholder instead (docs/DECISIONS.md, 073).
  test("reports the browser's page path with the row id replaced", () => {
    const event = dirtyErrorEvent();
    delete (event as { contexts?: unknown }).contexts;
    delete (event as { transaction?: unknown }).transaction;
    (event as { request?: unknown }).request = {
      url: "https://portal.example.com/portal/manage/accounts/0192a7c3-8f21-7abc-9def-0123456789ab",
    };

    expect(scrubErrorEvent(event)?.tags.route).toBe(
      "/portal/manage/accounts/[id]",
    );
  });

  test.each([
    ["/camille.exemple", "/[unknown]"],
    [`/activate/${fakeSessionToken}`, "/activate/[unknown]"],
    ["/portal/catalogue/camille", "/portal/catalogue/[unknown]"],
    ["/", "/"],
  ])("never sends a page address as it was typed: %#", (path, route) => {
    const event = dirtyErrorEvent();
    delete (event as { contexts?: unknown }).contexts;
    delete (event as { transaction?: unknown }).transaction;
    event.request = { url: `https://portal.example.com${path}` };
    expect(scrubErrorEvent(event)?.tags.route).toBe(route);

    delete (event as { request?: unknown }).request;
    event.transaction = path;
    const scrubbed = scrubErrorEvent(event);
    expect(scrubbed?.tags.route).toBe(route);
    expect(scrubbed?.transaction).toBe(route);
  });

  test("knows every route folder of src/app", () => {
    const folders = readdirSync("src/app", {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("("))
      .map((entry) => entry.name);

    expect(folders).toContain("portal");
    expect(folders.filter((name) => !routeSegments.has(name))).toEqual([]);
  });

  // The Sentry SDK gives an error without a stack one frame: the page itself.
  test.each([
    "app:///portal/manage/accounts/0192a7c3-8f21-7abc-9def-0123456789ab",
    "https://portal.example.com/camille.exemple",
    `https://portal.example.com/activate#${fakeSessionToken}`,
    "http://localhost:3000/camille%20exemple",
  ])("never sends a page address as a frame's file name: %#", (filename) => {
    expect(
      scrubErrorEvent({
        exception: {
          values: [
            {
              type: "TypeError",
              stacktrace: { frames: [{ filename, function: "?", lineno: 1 }] },
            },
          ],
        },
      })?.exception.values[0].stacktrace?.frames,
    ).toEqual([{ filename: "<anonymous>", function: "?", lineno: 1 }]);
  });

  test("cleans a query string off a frame's file name", () => {
    const event = dirtyErrorEvent();
    (
      event.exception as { values: { stacktrace?: unknown }[] }
    ).values[0].stacktrace = {
      frames: [
        {
          filename: `https://portal.example.com/main.js?token=${fakeSessionToken}`,
          function: "Object.callback",
          lineno: 1,
        },
      ],
    };

    const frames =
      scrubErrorEvent(event)?.exception.values[0].stacktrace?.frames;
    expect(frames?.[0].filename).toBe("https://portal.example.com/main.js");
    expect(sentText(frames ?? {})).not.toContain(fakeSessionToken);
  });
});

// The scrubber's result, narrowed for the assertions that follow: the throw
// fails a test that fed what the scrubber should have kept.
function scrubbedOf(event: RawErrorEvent) {
  const scrubbed = scrubErrorEvent(event);
  if (scrubbed === null) {
    throw new Error("Expected the scrubber to keep the event");
  }
  return scrubbed;
}

describe("errorReportFingerprint", () => {
  test("repeats when the kind, the route and the stack repeat", () => {
    const event = scrubbedOf(dirtyErrorEvent());
    const again = scrubbedOf(dirtyErrorEvent());

    expect(errorReportFingerprint(event)).toBe(errorReportFingerprint(again));
  });

  test("moves when the route moves", () => {
    const event = dirtyErrorEvent();
    const other = dirtyErrorEvent();
    (
      other.contexts as { nextjs: { router_path?: unknown } }
    ).nextjs.router_path = "/portal/manage/catalogue";

    expect(errorReportFingerprint(scrubbedOf(event))).not.toBe(
      errorReportFingerprint(scrubbedOf(other)),
    );
  });

  // The page path never enters the fingerprint: the same bug on many rows
  // of one page is one fingerprint — one per-page cap — not one per row.
  test("counts the same bug on many rows as one fingerprint", () => {
    const onRow = (uuid: string) => {
      const event = dirtyErrorEvent();
      delete (event as { contexts?: unknown }).contexts;
      delete (event as { transaction?: unknown }).transaction;
      (event as { request?: unknown }).request = {
        url: `https://portal.example.com/portal/manage/accounts/${uuid}`,
      };
      return scrubbedOf(event);
    };

    expect(
      errorReportFingerprint(onRow("0192a7c3-8f21-7abc-9def-0123456789ab")),
    ).toBe(
      errorReportFingerprint(onRow("0192a7c3-8f21-7abc-9def-0123456789ac")),
    );
  });
});

describe("isErrorClientIntegration", () => {
  // The defaults of @sentry/browser 11.27, plus the two @sentry/nextjs
  // ones: only the integrations that are about errors may stay. The
  // session envelope of release health (`BrowserSession`) leaves on every
  // page load, with no error, and `beforeSend` never sees it
  // (docs/DECISIONS.md, 073).
  test("keeps only the error integrations of the SDK's browser defaults", () => {
    const defaults = [
      "EventFilters",
      "FunctionToString",
      "ConversationId",
      "BrowserApiErrors",
      "Breadcrumbs",
      "Console",
      "GlobalHandlers",
      "LinkedErrors",
      "Dedupe",
      "HttpContext",
      "CultureContext",
      "BrowserSession",
      "BrowserTracing",
      "NextjsClientStackFrameNormalization",
    ];

    expect(defaults.filter(isErrorClientIntegration)).toEqual([
      "EventFilters",
      "FunctionToString",
      "BrowserApiErrors",
      "GlobalHandlers",
      "LinkedErrors",
      "Dedupe",
      "NextjsClientStackFrameNormalization",
    ]);
  });

  test("drops an integration it does not know", () => {
    expect(isErrorClientIntegration("Breadcrumbs")).toBe(false);
    expect(isErrorClientIntegration("BrowserSession")).toBe(false);
    expect(isErrorClientIntegration("SomethingNew")).toBe(false);
  });
});

describe("createErrorReportLimiter", () => {
  test("lets the first three identical errors through, and no more", () => {
    const allows = createErrorReportLimiter(3);
    const fingerprint = errorReportFingerprint(scrubbedOf(dirtyErrorEvent()));

    let sent = 0;
    for (let i = 0; i < 1000; i += 1) {
      if (allows(fingerprint)) {
        sent += 1;
      }
    }

    expect(sent).toBe(3);
  });

  test("counts each fingerprint on its own", () => {
    const allows = createErrorReportLimiter(3);
    const one = errorReportFingerprint(scrubbedOf(dirtyErrorEvent()));
    const event = dirtyErrorEvent();
    (event.exception as { values: { type?: unknown }[] }).values[0].type =
      "RangeError";
    const two = errorReportFingerprint(scrubbedOf(event));

    expect(allows(one)).toBe(true);
    expect(allows(two)).toBe(true);
    expect(allows(one)).toBe(true);
    expect(allows(one)).toBe(true);
    expect(allows(one)).toBe(false);
    expect(allows(two)).toBe(true);
    expect(allows(two)).toBe(true);
    expect(allows(two)).toBe(false);
  });
});

describe("createDailyErrorReportCap", () => {
  test("lets the day's quota through, and no more", () => {
    const day = "2026-12-17";
    const allows = createDailyErrorReportCap(300, () => day);

    let sent = 0;
    for (let i = 0; i < 1000; i += 1) {
      if (allows()) {
        sent += 1;
      }
    }

    expect(sent).toBe(300);
  });

  test("starts again the next day", () => {
    let day = "2026-12-17";
    const allows = createDailyErrorReportCap(2, () => day);

    expect(allows()).toBe(true);
    expect(allows()).toBe(true);
    expect(allows()).toBe(false);
    day = "2026-12-18";
    expect(allows()).toBe(true);
  });
});

describe("isServerReportedBoundaryError", () => {
  // A server render error reaches the boundary with a digest and without its
  // message: onRequestError has already reported it (docs/DECISIONS.md, 073).
  test("recognises a server render error", () => {
    expect(isServerReportedBoundaryError({ digest: "4321-abcd" })).toBe(true);
    expect(
      isServerReportedBoundaryError(
        new Error("client error") as Error & { digest?: string },
      ),
    ).toBe(false);
    expect(isServerReportedBoundaryError("not an object")).toBe(false);
    expect(isServerReportedBoundaryError(null)).toBe(false);
  });
});
