import { APIError } from "better-auth/api";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  issueActivationLink,
  setPasswordFromLink,
} from "@/lib/auth/activation-link";
import { auth, hashPassword, SESSION_DAYS } from "@/lib/auth/auth";
import { handleAuthRequest } from "@/lib/auth/auth-route";
import { db } from "@/lib/core/db";
import {
  appUrl,
  authRequest,
  cookieOf,
  createAccount,
  deactivate,
  sendSignIn,
  signInRequest,
} from "../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const intruder = {
  name: "Intruder",
  email: "intruder@example.com",
  password: "a-long-enough-password",
  role: "ADMIN",
};

describe("public sign-up", () => {
  test("is not reachable", async () => {
    const response = await handleAuthRequest(
      authRequest("sign-up/email", { body: intruder }),
    );

    expect(response.status).toBe(404);
    expect(await db.user.count()).toBe(0);
  });

  // Even if the endpoint were exposed one day.
  test("is disabled in the library itself, over HTTP", async () => {
    const response = await auth
      .handler(authRequest("sign-up/email", { body: intruder }))
      .catch((error) => error);

    expect(response.status).not.toBe(200);
    expect(await response.json?.()).toMatchObject({
      code: "EMAIL_PASSWORD_SIGN_UP_DISABLED",
    });
    expect(await db.user.count()).toBe(0);
  });

  test("is disabled in the library itself, from server code", async () => {
    await expect(
      auth.api.signUpEmail({ body: intruder }),
    ).rejects.toBeInstanceOf(APIError);

    expect(await db.user.count()).toBe(0);
  });
});

describe("the endpoint allowlist", () => {
  // Every endpoint the installed library defines, so an upgrade is covered too.
  const endpoints = Object.values(auth.api).flatMap((endpoint) => {
    const { path, options } = endpoint as unknown as {
      path?: string;
      options?: { method?: string | string[] };
    };
    if (!path) return [];
    return [options?.method ?? "GET"].flat().map((method) => ({
      method: method === "*" ? "POST" : method,
      path: path.slice(1).replace(/:[^/]+/g, "x"),
    }));
  });
  const allowed = ["POST sign-in/email", "POST sign-out"];

  test("blocks every other endpoint of the library", async () => {
    expect(endpoints.length).toBeGreaterThan(20);
    const user = await createAccount({ role: "ADMIN" });
    const cookie = cookieOf(await sendSignIn(user.email, user.password));

    const reachable: string[] = [];
    for (const { method, path } of endpoints) {
      const response = await handleAuthRequest(
        authRequest(path, { method, cookie, body: intruder }),
      );
      if (response.status !== 404) {
        reachable.push(`${method} ${path}`);
      }
    }

    expect(reachable.sort()).toEqual(allowed);
  });

  test.each([
    ["GET", "sign-in/email"],
    ["GET", "sign-out"],
    ["POST", "sign-in/email/"],
    ["POST", "SIGN-IN/EMAIL"],
    ["POST", "sign-in%2Femail"],
    ["POST", "update-user/../sign-up/email"],
  ])("refuses %s %s", async (method, path) => {
    const response = await handleAuthRequest(authRequest(path, { method }));

    expect(response.status).toBe(404);
  });
});

// The cookies of a response that give the browser a session. A cookie that only
// clears one has no value.
function sessionCookiesIssued(response: Response) {
  return response.headers
    .getSetCookie()
    .filter((cookie) => /^[^=;]*session_token=[^;]/.test(cookie));
}

describe("sign-in", () => {
  test("opens a session that records no address or browser", async () => {
    const user = await createAccount();

    const response = await sendSignIn(user.email, user.password, {
      headers: { "user-agent": "Test Browser" },
    });

    expect(response.status).toBe(200);
    // The check used for refusals below does see a session cookie.
    expect(sessionCookiesIssued(response)).toHaveLength(1);
    expect(await db.session.findMany()).toMatchObject([
      { userId: user.id, ipAddress: null, userAgent: null },
    ]);
  });

  test("keeps signing in a password shorter than today's new password rules", async () => {
    const email = "old-coach@example.com";
    const oldPassword = "ancien-mdp";
    const user = await db.user.create({
      data: { name: "Camille Exemple", email },
    });
    const { url } = await db.$transaction((tx) =>
      issueActivationLink(tx, { userId: user.id, appUrl }),
    );
    await setPasswordFromLink(
      db,
      { token: new URL(url).hash.slice(1), password: oldPassword },
      hashPassword,
    );

    const response = await sendSignIn(email, oldPassword);

    expect(response.status).toBe(200);
  });

  test("ignores the case of the email", async () => {
    const user = await createAccount();

    const response = await sendSignIn(user.email.toUpperCase(), user.password);

    expect(response.status).toBe(200);
  });

  test("keeps a phone signed in for 60 days, with no renewal", async () => {
    const user = await createAccount();
    const before = Date.now();

    const response = await sendSignIn(user.email, user.password);

    expect(SESSION_DAYS).toBe(60);
    expect(response.headers.getSetCookie()[0]).toContain("Max-Age=5184000");
    const session = await db.session.findFirstOrThrow();
    const days = (session.expiresAt.getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThan(59.99);
    expect(days).toBeLessThan(60.01);
  });

  test.each([
    ["a wrong password", { password: "not-the-password" }],
    ["an unknown email", { email: "nobody@example.com" }],
  ])("is refused for %s", async (_case, change) => {
    const user = await createAccount();
    const input = { ...user, ...change };

    const response = await sendSignIn(input.email, input.password);

    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await db.session.count()).toBe(0);
  });

  test("is refused for a deactivated account", async () => {
    const user = await createAccount();
    await deactivate(user.id);

    const response = await sendSignIn(user.email, user.password);

    expect(response.status).toBe(401);
    expect(sessionCookiesIssued(response)).toEqual([]);
    expect(await db.session.count()).toBe(0);
  });

  test("is refused before a password was ever set", async () => {
    await db.user.create({
      data: { name: "Invited", email: "invited@example.com" },
    });

    const response = await sendSignIn("invited@example.com", "any-password-1");

    expect(response.status).toBe(401);
  });

  test("is refused when sent from another site", async () => {
    const user = await createAccount();

    const response = await sendSignIn(user.email, user.password, {
      origin: "https://attacker.example.com",
      headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors" },
    });

    expect(response.status).toBe(403);
    expect(await db.session.count()).toBe(0);
  });
});

describe("sign-out", () => {
  test("ends that session only", async () => {
    const user = await createAccount();
    const cookie = cookieOf(await sendSignIn(user.email, user.password));
    await sendSignIn(user.email, user.password);

    const response = await handleAuthRequest(
      authRequest("sign-out", { cookie }),
    );

    expect(response.status).toBe(200);
    expect(await db.session.count()).toBe(1);
    expect(response.headers.getSetCookie().join()).toContain("Max-Age=0");
  });

  test("is refused when sent from another site", async () => {
    const user = await createAccount();
    const cookie = cookieOf(await sendSignIn(user.email, user.password));

    const response = await handleAuthRequest(
      authRequest("sign-out", {
        cookie,
        origin: "https://attacker.example.com",
      }),
    );

    expect(response.status).toBe(403);
    expect(await db.session.count()).toBe(1);
  });
});

describe("session cookies", () => {
  // A second instance, configured with the address used in production.
  async function productionHandler() {
    vi.stubEnv("BETTER_AUTH_URL", "https://portal.example.com");
    vi.resetModules();
    return (await import("@/lib/auth/auth-route")).handleAuthRequest;
  }

  test("are HttpOnly and Secure when the app is served over https", async () => {
    const user = await createAccount();
    const handle = await productionHandler();

    const response = await handle(
      signInRequest(user.email, user.password, {
        base: "https://portal.example.com",
        origin: "https://portal.example.com",
      }),
    );

    expect(response.status).toBe(200);
    const [cookie, ...others] = response.headers.getSetCookie();
    expect(others).toEqual([]);
    expect(cookie).toMatch(/^__Secure-better-auth\.session_token=/);
    const attributes = cookie?.toLowerCase().split("; ") ?? [];
    expect(attributes).toEqual(
      expect.arrayContaining([
        "httponly",
        "secure",
        "samesite=lax",
        "path=/",
        "max-age=5184000",
      ]),
    );
  });

  test("stay HttpOnly on this computer, over plain http", async () => {
    const user = await createAccount();

    const response = await sendSignIn(user.email, user.password);

    expect(response.headers.getSetCookie()[0]).toContain("HttpOnly");
    expect(appUrl.startsWith("http://localhost")).toBe(true);
  });
});

describe("unexpected errors", () => {
  test("answer 500 and log only the kind of error", async () => {
    const user = await createAccount();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db.rateLimit, "findMany").mockRejectedValue(
      Object.assign(new Error("do-not-print"), { code: "P1001" }),
    );

    const response = await sendSignIn(user.email, user.password);

    expect(response.status).toBe(500);
    expect(await response.text()).toBe("");
    expect(log.mock.calls).toEqual([
      ["Authentication request failed: Error (P1001)"],
    ]);
  });
});
