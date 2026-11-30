// The account actions, called directly as anyone on the internet could. Only the
// headers of the request being served are faked: sessions and cookies are real.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { activateAccount } from "@/app/(auth)/activate/actions";
import * as actions from "@/app/portal/manage/accounts/actions";
import { readCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import {
  appUrl,
  cookieOf,
  createAccount,
  deactivate,
  sendSignIn,
} from "../../../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../../../tests/support/empty-database";

// The cookie of the current test, or of one request among several at once.
const incoming = vi.hoisted(() => ({ cookie: "" }));
const perRequest = new AsyncLocalStorage<string>();
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: perRequest.getStore() ?? incoming.cookie }),
}));
// Only works inside a request served by Next.js.
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

beforeEach(async () => {
  incoming.cookie = "";
  vi.mocked(refresh).mockClear();
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

// To call them by name.
const everyAction = { ...actions };

let address = 0;
// Sign-in is limited per client address, so each one gets its own.
function nextAddress() {
  address += 1;
  return `198.19.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signInAs(email: string, password: string) {
  const response = await sendSignIn(email, password, { ip: nextAddress() });
  return { status: response.status, cookie: cookieOf(response) };
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const { cookie } = await signInAs(user.email, user.password);
  incoming.cookie = cookie;
  return { ...user, cookie };
}

const hasAccess = async (cookie: string) =>
  Boolean(await readCurrentUser(new Headers({ cookie })));

const tokenOf = (url: string) => new URL(url).hash.slice(1);
const newPassword = "a-new-long-password";

const versionOf = async (id: string) =>
  (await db.user.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString();

// Everything an action could change, to show that a refused one changed nothing.
async function wholeDatabase() {
  const byId = { orderBy: { id: "asc" } } as const;
  return {
    users: await db.user.findMany(byId),
    accounts: await db.account.findMany(byId),
    sessions: await db.session.findMany(byId),
    links: await db.activationToken.findMany(byId),
  };
}

async function created(email = "noa@example.com") {
  const result = await actions.createAccount({
    name: "Noa Exemple",
    email,
    role: "COACH",
  });
  if (result.status !== "created") {
    throw new Error(result.status);
  }
  return result;
}

describe("who may call the account actions", () => {
  // A valid request for each action, aimed at another account: only access
  // stands in its way. A new action must be added here.
  type Target = { id: string; version: string };
  const requests: Record<
    keyof typeof actions,
    (target: Target) => Promise<{ status: string }>
  > = {
    createAccount: () =>
      actions.createAccount({
        name: "Intrus Exemple",
        email: "intruder@example.com",
        role: "ADMIN",
      }),
    updateAccount: ({ id, version }) =>
      actions.updateAccount({
        userId: id,
        version,
        name: "Camille Exemple",
        email: "taken-over@example.com",
        role: "ADMIN",
      }),
    createLink: ({ id }) => actions.createLink({ userId: id }),
    deactivateAccount: ({ id }) => actions.deactivateAccount({ userId: id }),
    reactivateAccount: ({ id }) => actions.reactivateAccount({ userId: id }),
  };

  const callers: [string, string, () => Promise<unknown>][] = [
    ["a visitor", "signed-out", async () => {}],
    ["a coach", "forbidden", () => signedIn("COACH")],
    [
      // Its session is left in place: the account alone must refuse it.
      "a deactivated admin",
      "signed-out",
      async () => deactivate((await signedIn("ADMIN")).id),
    ],
    [
      "a demoted admin",
      "forbidden",
      async () => {
        const { id } = await signedIn("ADMIN");
        await db.user.update({ where: { id }, data: { role: "COACH" } });
      },
    ],
    [
      "an admin whose session has ended",
      "signed-out",
      async () => {
        await signedIn("ADMIN");
        await db.session.deleteMany();
      },
    ],
    [
      "a forged cookie",
      "signed-out",
      async () => {
        await signedIn("ADMIN");
        const { token } = await db.session.findFirstOrThrow();
        incoming.cookie = `better-auth.session_token=${token}.${"A".repeat(43)}=`;
      },
    ],
  ];

  test("the list below names every action", () => {
    expect(Object.keys(requests).sort()).toEqual(Object.keys(actions).sort());
  });

  describe.each(callers)("%s", (_caller, refusal, become) => {
    test.each(Object.entries(requests))("is refused %s", async (name, send) => {
      // An admin who stays, and a target that every action would change.
      await createAccount({ role: "ADMIN" });
      const target = await createAccount();
      if (name === "reactivateAccount") {
        await deactivate(target.id);
      }
      await become();
      const version = await versionOf(target.id);
      const before = await wholeDatabase();

      const result = await send({ id: target.id, version });

      expect(result).toEqual({ status: refusal });
      expect(await wholeDatabase()).toEqual(before);
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  // The input is not looked at first, so nothing is learned from it. This also
  // shows that the first check asks for an admin: the one under the lock is never
  // reached with an input like these.
  describe.each([
    ["a visitor", "signed-out", async () => {}],
    ["a coach", "forbidden", () => signedIn("COACH")],
  ])("%s who sends nonsense", (_caller, refusal, become) => {
    test.each(Object.keys(actions) as (keyof typeof actions)[])(
      "is refused %s before the input is read",
      async (name) => {
        await become();

        for (const input of [undefined, null, "x", {}, { userId: "x" }]) {
          expect(await everyAction[name](input)).toEqual({ status: refusal });
        }
      },
    );
  });
});

// A Server Action is a public endpoint: it can receive anything.
describe("invalid input from an admin", () => {
  const unusable = [undefined, null, "text", [], {}, { userId: "1" }];

  test.each(["createLink", "deactivateAccount", "reactivateAccount"] as const)(
    "%s answers invalid and changes nothing",
    async (name) => {
      await signedIn("ADMIN");
      const before = await wholeDatabase();

      for (const input of unusable) {
        expect(await everyAction[name](input)).toEqual({ status: "invalid" });
      }

      expect(await wholeDatabase()).toEqual(before);
    },
  );

  test("createAccount says which fields are wrong", async () => {
    await signedIn("ADMIN");
    const before = await wholeDatabase();

    const result = await actions.createAccount({
      name: " ",
      email: "coach",
      role: "OWNER",
    });

    expect(result).toEqual({
      status: "invalid-fields",
      errors: {
        name: "Saisissez un nom.",
        email: "Saisissez une adresse e-mail valide.",
        role: "Choisissez un rôle.",
      },
    });
    expect(await wholeDatabase()).toEqual(before);
  });

  test("updateAccount says which fields are wrong", async () => {
    const admin = await signedIn("ADMIN");

    const result = await actions.updateAccount({
      userId: admin.id,
      version: await versionOf(admin.id),
      name: "",
      email: admin.email,
      role: "ADMIN",
    });

    expect(result).toEqual({
      status: "invalid-fields",
      errors: { name: "Saisissez un nom." },
    });
  });

  test("updateAccount answers invalid for a bad id or version", async () => {
    const admin = await signedIn("ADMIN");

    const result = await actions.updateAccount({
      userId: "1",
      version: "now",
      name: admin.email,
      email: admin.email,
      role: "ADMIN",
    });

    expect(result).toEqual({ status: "invalid" });
  });
});

describe("createAccount", () => {
  test("creates the account and returns a link that activates it", async () => {
    await signedIn("ADMIN");

    const result = await created(" Noa@Example.COM ");

    expect(result.link.kind).toBe("activation");
    expect(new URL(result.link.url).origin).toBe(appUrl);
    expect(
      await db.user.findUniqueOrThrow({ where: { id: result.userId } }),
    ).toMatchObject({ email: "noa@example.com", role: "COACH" });
    expect(refresh).toHaveBeenCalledOnce();
    expect(
      await activateAccount({
        token: tokenOf(result.link.url),
        password: newPassword,
      }),
    ).toEqual({ status: "done" });
    expect((await signInAs("noa@example.com", newPassword)).status).toBe(200);
  });

  test("takes nothing but the name, email and role from its input", async () => {
    await signedIn("ADMIN");
    const id = randomUUID();

    const result = await actions.createAccount({
      id,
      name: "Noa Exemple",
      email: "noa@example.com",
      role: "COACH",
      deactivatedAt: new Date(),
      emailVerified: true,
    });

    expect(result.status).toBe("created");
    const stored = await db.user.findUniqueOrThrow({
      where: { email: "noa@example.com" },
    });
    expect(stored.id).not.toBe(id);
    expect(stored).toMatchObject({ deactivatedAt: null, emailVerified: false });
  });

  test.each(["noa@example.com", "NOA@EXAMPLE.COM", "  Noa@Example.com  "])(
    "refuses an email already used, written %j",
    async (email) => {
      await signedIn("ADMIN");
      await created();

      expect(
        await actions.createAccount({ name: "Autre", email, role: "COACH" }),
      ).toEqual({ status: "email-taken", deactivated: false });
      expect(await db.user.count()).toBe(2);
    },
  );
});

describe("createLink", () => {
  test("cancels the earlier link", async () => {
    await signedIn("ADMIN");
    const first = await created();

    const second = await actions.createLink({ userId: first.userId });

    expect(second).toMatchObject({
      status: "issued",
      link: { kind: "activation" },
    });
    const activate = (url: string) =>
      activateAccount({ token: tokenOf(url), password: newPassword });
    expect(await activate(first.link.url)).toEqual({ status: "invalid-link" });
    if (second.status === "issued") {
      expect(await activate(second.link.url)).toEqual({ status: "done" });
    }
  });

  test("a reset link ends the sessions once its password is set", async () => {
    const admin = await signedIn("ADMIN");
    const coach = await createAccount();
    const phone = await signInAs(coach.email, coach.password);
    const laptop = await signInAs(coach.email, coach.password);

    const result = await actions.createLink({ userId: coach.id });

    if (result.status !== "issued") {
      throw new Error(result.status);
    }
    expect(result.link.kind).toBe("reset");
    // Nothing changes for the coach until the link is used.
    expect(await hasAccess(phone.cookie)).toBe(true);

    await activateAccount({
      token: tokenOf(result.link.url),
      password: newPassword,
    });

    expect(await hasAccess(phone.cookie)).toBe(false);
    expect(await hasAccess(laptop.cookie)).toBe(false);
    expect(await hasAccess(admin.cookie)).toBe(true);
    expect((await signInAs(coach.email, coach.password)).status).toBe(401);
    expect((await signInAs(coach.email, newPassword)).status).toBe(200);
  });

  test.each([
    ["not-found", async () => randomUUID()],
    [
      "deactivated",
      async () => {
        const coach = await createAccount();
        await deactivate(coach.id);
        return coach.id;
      },
    ],
  ])("answers %s and refreshes the screen", async (status, target) => {
    await signedIn("ADMIN");

    expect(await actions.createLink({ userId: await target() })).toEqual({
      status,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("deactivateAccount and reactivateAccount", () => {
  test("deactivating ends access at once and blocks sign-in and links", async () => {
    await signedIn("ADMIN");
    const coach = await createAccount();
    const phone = await signInAs(coach.email, coach.password);
    const link = await actions.createLink({ userId: coach.id });

    expect(await actions.deactivateAccount({ userId: coach.id })).toEqual({
      status: "deactivated",
      allLinksCancelled: false,
      signedOut: false,
    });

    expect(await db.session.count({ where: { userId: coach.id } })).toBe(0);
    expect(await hasAccess(phone.cookie)).toBe(false);
    expect((await signInAs(coach.email, coach.password)).status).toBe(401);
    if (link.status === "issued") {
      expect(
        await activateAccount({
          token: tokenOf(link.link.url),
          password: newPassword,
        }),
      ).toEqual({ status: "invalid-link" });
    }
    expect(await db.user.count({ where: { id: coach.id } })).toBe(1);

    expect(await actions.reactivateAccount({ userId: coach.id })).toEqual({
      status: "reactivated",
    });

    expect(await hasAccess(phone.cookie)).toBe(false);
    expect((await signInAs(coach.email, coach.password)).status).toBe(401);
  });

  test.each([
    ["deactivateAccount", "already-deactivated", true],
    ["reactivateAccount", "not-deactivated", false],
  ] as const)(
    "%s answers %s when there is nothing to do",
    async (name, status, deactivated) => {
      await signedIn("ADMIN");
      const coach = await createAccount();
      if (deactivated) {
        await deactivate(coach.id);
      }

      expect(await everyAction[name]({ userId: coach.id })).toEqual({ status });
      expect(refresh).toHaveBeenCalledOnce();
    },
  );

  // The attack: keep a link to another admin's account, and use it after being
  // removed.
  test("a link a removed admin kept cannot take over another account", async () => {
    const removed = await signedIn("ADMIN");
    const target = await signedIn("ADMIN");
    const kept = await perRequest.run(removed.cookie, () =>
      actions.createLink({ userId: target.id }),
    );
    if (kept.status !== "issued") {
      throw new Error(kept.status);
    }

    expect(
      await actions.deactivateAccount({ userId: removed.id }),
    ).toMatchObject({ status: "deactivated", allLinksCancelled: true });

    expect(
      await activateAccount({
        token: tokenOf(kept.link.url),
        password: newPassword,
      }),
    ).toEqual({ status: "invalid-link" });
    expect(await hasAccess(target.cookie)).toBe(true);
    expect((await signInAs(target.email, target.password)).status).toBe(200);
  });

  test("the only admin cannot deactivate their account", async () => {
    const admin = await signedIn("ADMIN");

    expect(await actions.deactivateAccount({ userId: admin.id })).toEqual({
      status: "last-admin",
    });
    expect(await hasAccess(admin.cookie)).toBe(true);
  });

  test("an admin who deactivates themselves is told they are signed out", async () => {
    const admin = await signedIn("ADMIN");
    await createAccount({ role: "ADMIN" });

    expect(await actions.deactivateAccount({ userId: admin.id })).toEqual({
      status: "deactivated",
      allLinksCancelled: true,
      signedOut: true,
    });
    // A refresh would send the sign-in redirect with the answer.
    expect(refresh).not.toHaveBeenCalled();
    expect(await hasAccess(admin.cookie)).toBe(false);
  });
});

describe("updateAccount", () => {
  async function update(
    userId: string,
    changes: Partial<{ name: string; email: string; role: string }>,
  ) {
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    return actions.updateAccount({
      userId,
      version: user.updatedAt.toISOString(),
      name: user.name,
      email: user.email,
      role: user.role,
      ...changes,
    });
  }

  test("saves a new name without ending anything", async () => {
    await signedIn("ADMIN");
    const coach = await createAccount();
    const phone = await signInAs(coach.email, coach.password);

    expect(await update(coach.id, { name: " Sacha Exemple " })).toEqual({
      status: "updated",
      accessEnded: false,
      allLinksCancelled: false,
      signedOut: false,
    });
    expect(await hasAccess(phone.cookie)).toBe(true);
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("a new email ends the sessions and is the one that signs in", async () => {
    await signedIn("ADMIN");
    const coach = await createAccount();
    const phone = await signInAs(coach.email, coach.password);

    expect(await update(coach.id, { email: " Sacha@Example.com" })).toEqual({
      status: "updated",
      accessEnded: true,
      allLinksCancelled: false,
      signedOut: false,
    });
    expect(await hasAccess(phone.cookie)).toBe(false);
    expect((await signInAs(coach.email, coach.password)).status).toBe(401);
    expect((await signInAs("sacha@example.com", coach.password)).status).toBe(
      200,
    );
  });

  test("the only admin cannot demote themselves", async () => {
    const admin = await signedIn("ADMIN");

    expect(await update(admin.id, { role: "COACH" })).toEqual({
      status: "last-admin",
    });
    expect(await hasAccess(admin.cookie)).toBe(true);
  });

  test.each([
    ["role", { role: "COACH" }, true],
    ["email", { email: "moved@example.com" }, false],
  ] as const)(
    "an admin who changes their own %s is told they are signed out",
    async (_field, changes, allLinksCancelled) => {
      const admin = await signedIn("ADMIN");
      await createAccount({ role: "ADMIN" });

      expect(await update(admin.id, changes)).toEqual({
        status: "updated",
        accessEnded: true,
        allLinksCancelled,
        signedOut: true,
      });
      expect(refresh).not.toHaveBeenCalled();
      expect(await hasAccess(admin.cookie)).toBe(false);
    },
  );

  test("an admin who changes their own name stays signed in", async () => {
    const admin = await signedIn("ADMIN");

    expect(await update(admin.id, { name: "Alex Exemple" })).toMatchObject({
      signedOut: false,
    });
    expect(await hasAccess(admin.cookie)).toBe(true);
  });
});

// Two requests, two sessions, served at once.
describe("two admins who act on each other at once", () => {
  test.each(["deactivateAccount", "updateAccount"] as const)(
    "with %s leave one admin signed in",
    async (name) => {
      for (let round = 0; round < 5; round += 1) {
        await emptyDatabase(db);
        const admins = [await signedIn("ADMIN"), await signedIn("ADMIN")];
        const [first, second] = admins as [
          (typeof admins)[number],
          (typeof admins)[number],
        ];
        const send = async (actor: typeof first, target: typeof first) => {
          const input = {
            userId: target.id,
            version: await versionOf(target.id),
            name: "Camille Exemple",
            email: target.email,
            role: "COACH",
          };
          return perRequest.run(actor.cookie, () => everyAction[name](input));
        };

        const results = await Promise.all([
          send(first, second),
          send(second, first),
        ]);

        const done = results.filter((r) =>
          ["updated", "deactivated"].includes(r.status),
        );
        expect(done).toHaveLength(1);
        // The other is refused by the check of the session or, if it was
        // already past it, by the second check under the lock.
        const refused = results.find((r) => !done.includes(r));
        expect(["forbidden", "signed-out"]).toContain(refused?.status);
        expect(
          await db.user.count({
            where: { role: "ADMIN", deactivatedAt: null },
          }),
        ).toBe(1);
      }
    },
    60_000,
  );
});

describe("what the actions write to the logs", () => {
  test("a link is never logged", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (method) => vi.spyOn(console, method).mockImplementation(() => {}),
    );
    await signedIn("ADMIN");

    const first = await created();
    const second = await actions.createLink({ userId: first.userId });

    const written = JSON.stringify(spies.map((spy) => spy.mock.calls));
    const urls = [
      first.link.url,
      second.status === "issued" ? second.link.url : "",
    ];
    for (const url of urls) {
      // Compared as true or false, so a failure cannot print the token.
      expect(tokenOf(url).length).toBe(43);
      expect(written.includes(tokenOf(url))).toBe(false);
    }
  });

  test.each([
    ["createAccount", "Account creation failed"],
    ["updateAccount", "Account update failed"],
    ["createLink", "Link creation failed"],
    ["deactivateAccount", "Account deactivation failed"],
    ["reactivateAccount", "Account reactivation failed"],
  ] as const)(
    "%s answers failed and logs only the kind of an unexpected error",
    async (name, context) => {
      const admin = await signedIn("ADMIN");
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(db, "$transaction").mockRejectedValueOnce(
        Object.assign(new Error(admin.email), { code: "P1001" }),
      );

      const result = await everyAction[name]({
        userId: admin.id,
        version: new Date().toISOString(),
        name: "Camille Exemple",
        email: "someone@example.com",
        role: "COACH",
      });

      expect(result).toEqual({ status: "failed" });
      expect(log.mock.calls).toEqual([[`${context}: Error (P1001)`]]);
    },
  );
});
