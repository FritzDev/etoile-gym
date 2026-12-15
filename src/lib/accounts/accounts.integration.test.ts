import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import {
  addAccount,
  createAccountLink,
  deactivateAccount,
  editAccount,
  findAccount,
  parseAccountFilters,
  reactivateAccount,
  readAccountsPages,
} from "@/lib/accounts/accounts";
import { hashToken, setPasswordFromLink } from "@/lib/auth/activation-link";
import { readCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { decodePageCursor } from "@/lib/core/pagination";
import {
  appUrl,
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../tests/support/auth-requests";
import { createTeam } from "../../../tests/support/costume-records";
import { emptyDatabase } from "../../../tests/support/empty-database";
import { readWholeList } from "../../../tests/support/whole-list";

beforeEach(() => emptyDatabase(db));

const fakeHash = async (password: string) => `hashed:${password}`;
const hasAccess = async (cookie: string) =>
  Boolean(await readCurrentUser(new Headers({ cookie })));
const tokenOf = (url: string) => new URL(url).hash.slice(1);
const day = 24 * 60 * 60 * 1000;

// An activated account, without the cost of hashing a real password.
async function member(
  role: "ADMIN" | "COACH" = "COACH",
  name = "Camille Exemple",
) {
  const email = `${role.toLowerCase()}-${randomUUID()}@example.com`;
  const { id } = await db.user.create({ data: { name, email, role } });
  await db.account.create({
    data: {
      userId: id,
      providerId: "credential",
      accountId: id,
      password: "hashed:old",
    },
  });
  return { id, email, name, role };
}

function invite(actorId: string, email = "new@example.com") {
  return addAccount(db, {
    actorId,
    name: "Noa Exemple",
    email,
    role: "COACH",
    appUrl,
  });
}

async function invited(actorId: string, email?: string) {
  const result = await invite(actorId, email);
  if (result.status !== "created") {
    throw new Error(result.status);
  }
  return result;
}

async function versionOf(userId: string) {
  const account = await findAccount(db, userId);
  return account?.version ?? "";
}

// Every account, not only the first page: these assertions cover the whole list.
const allAccounts = () =>
  readWholeList((pageSize) =>
    readAccountsPages(
      db,
      parseAccountFilters({ state: "all" }),
      1,
      null,
      pageSize,
    ),
  );

async function edit(
  actorId: string,
  userId: string,
  changes: { name?: string; email?: string; role?: "ADMIN" | "COACH" },
) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  return editAccount(db, {
    actorId,
    userId,
    version: user.updatedAt.toISOString(),
    name: user.name,
    email: user.email,
    role: user.role,
    ...changes,
  });
}

const demote = (actorId: string, userId: string) =>
  edit(actorId, userId, { role: "COACH" });
type Change = (actorId: string, userId: string) => Promise<{ status: string }>;

const deactivate = (actorId: string, userId: string) =>
  deactivateAccount(db, { actorId, userId });
const reactivate = (actorId: string, userId: string) =>
  reactivateAccount(db, { actorId, userId });
const newLink = (actorId: string, userId: string) =>
  createAccountLink(db, { actorId, userId, appUrl });

function use(url: string, password = "a-new-password") {
  return setPasswordFromLink(db, { token: tokenOf(url), password }, fakeHash);
}

async function openSession(userId: string) {
  await db.session.create({
    data: {
      userId,
      token: randomUUID(),
      expiresAt: new Date(Date.now() + day),
    },
  });
}

// What gives access to an account.
async function waysIn(userId: string) {
  return {
    sessions: await db.session.count({ where: { userId } }),
    unusedLinks: await db.activationToken.count({
      where: { userId, usedAt: null },
    }),
    passwords: await db.account.count({
      where: { userId, password: { not: null } },
    }),
  };
}

// Waits until this many database sessions are waiting for a lock.
async function untilWaiting(requests: number) {
  await expect
    .poll(async () => {
      const [row] = await db.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      return row?.waiting;
    })
    .toBe(requests);
}

const activeAdmins = () =>
  db.user.count({
    where: {
      role: "ADMIN",
      deactivatedAt: null,
      accounts: { some: { password: { not: null } } },
    },
  });

describe("addAccount", () => {
  test.each(["COACH", "ADMIN"] as const)(
    "creates a %s waiting for activation, with a link that works",
    async (role) => {
      const admin = await member("ADMIN");

      const result = await addAccount(db, {
        actorId: admin.id,
        name: "Noa Exemple",
        email: "noa@example.com",
        role,
        appUrl,
      });

      if (result.status !== "created") {
        throw new Error(result.status);
      }
      expect(await findAccount(db, result.userId)).toMatchObject({
        name: "Noa Exemple",
        email: "noa@example.com",
        role,
        state: "waiting",
        link: { expired: false, expiresAt: result.expiresAt },
      });
      const stored = await db.activationToken.findFirstOrThrow({
        where: { userId: result.userId },
      });
      expect(stored.tokenHash).toBe(hashToken(tokenOf(result.url)));
      expect(await use(result.url)).toBe(true);
    },
  );

  test("refuses an email that an account already has", async () => {
    const admin = await member("ADMIN");
    const coach = await member();

    expect(await invite(admin.id, coach.email)).toEqual({
      status: "email-taken",
      deactivated: false,
    });
    expect(await db.user.count()).toBe(2);
  });

  test("says that the account with this email is deactivated", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    await deactivate(admin.id, coach.id);

    expect(await invite(admin.id, coach.email)).toEqual({
      status: "email-taken",
      deactivated: true,
    });
  });

  test("creates one account when one email is added many times at once", async () => {
    const admin = await member("ADMIN");

    const results = await Promise.all(
      Array.from({ length: 8 }, () => invite(admin.id)),
    );

    expect(results.map((r) => r.status).sort()).toEqual([
      "created",
      ...Array<string>(7).fill("email-taken"),
    ]);
    expect(await db.user.count()).toBe(2);
    expect(await db.activationToken.count()).toBe(1);
  });
});

describe("a coach's teams", () => {
  test("are shown by the list and the detail, sorted by name", async () => {
    const coach = await member();
    const team = await createTeam(db, { name: "Poussines" });
    const other = await createTeam(db, { name: "Benjamins" });
    await db.user.update({
      where: { id: coach.id },
      data: { teams: { connect: [{ id: team.id }, { id: other.id }] } },
    });

    const detail = await findAccount(db, coach.id);
    expect(detail?.teams).toEqual([
      { id: other.id, name: "Benjamins", deactivated: false },
      { id: team.id, name: "Poussines", deactivated: false },
    ]);
    const listed = (await allAccounts()).find(({ id }) => id === coach.id);
    expect(listed?.teams.map(({ name }) => name)).toEqual([
      "Benjamins",
      "Poussines",
    ]);
  });

  test("a new account has none, and an edit leaves the linked teams as they are", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });

    const created = await addAccount(db, {
      actorId: admin.id,
      name: "Noa Exemple",
      email: "noa@example.com",
      role: "COACH",
      appUrl,
    });
    if (created.status !== "created") {
      throw new Error(created.status);
    }
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: created.userId },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [] });

    const user = await db.user.findUniqueOrThrow({ where: { id: coach.id } });
    expect(
      await editAccount(db, {
        actorId: admin.id,
        userId: coach.id,
        version: user.updatedAt.toISOString(),
        name: "Camille Renommée",
        email: coach.email,
        role: "COACH",
      }),
    ).toMatchObject({ status: "updated" });
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });
  });

  test("a stale form saves nothing, and a role change keeps the teams", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    const user = await db.user.findUniqueOrThrow({ where: { id: coach.id } });

    // Another admin changes the account after this form was loaded.
    await db.user.update({
      where: { id: coach.id },
      data: { name: "Nom Changé Ailleurs" },
    });
    expect(
      await editAccount(db, {
        actorId: admin.id,
        userId: coach.id,
        version: user.updatedAt.toISOString(),
        name: "Camille Exemple",
        email: coach.email,
        role: "ADMIN",
      }),
    ).toEqual({ status: "stale" });
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });

    const fresh = await db.user.findUniqueOrThrow({ where: { id: coach.id } });
    const teamBefore = await db.team.findUniqueOrThrow({
      where: { id: team.id },
      select: { updatedAt: true },
    });
    expect(
      await editAccount(db, {
        actorId: admin.id,
        userId: coach.id,
        version: fresh.updatedAt.toISOString(),
        name: "Camille Exemple",
        email: coach.email,
        role: "ADMIN",
      }),
    ).toMatchObject({ status: "updated" });
    // A promotion keeps the team: an admin can book for it like a coach
    // (docs/DECISIONS.md, 049).
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });
    // The team screen shows the new role, so its version moved too
    // (lessons learned, L40).
    const promotedTeam = await db.team.findUniqueOrThrow({
      where: { id: team.id },
      select: { updatedAt: true },
    });
    expect(promotedTeam).not.toEqual(teamBefore);

    // So does a demotion.
    const promoted = await db.user.findUniqueOrThrow({
      where: { id: coach.id },
    });
    expect(
      await editAccount(db, {
        actorId: admin.id,
        userId: coach.id,
        version: promoted.updatedAt.toISOString(),
        name: "Camille Exemple",
        email: coach.email,
        role: "COACH",
      }),
    ).toMatchObject({ status: "updated" });
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });
    expect(
      await db.team.findUniqueOrThrow({
        where: { id: team.id },
        select: { updatedAt: true },
      }),
    ).not.toEqual(promotedTeam);
  });

  test("a deactivated team stays attached when another field changes", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    await db.team.update({
      where: { id: team.id },
      data: { deactivatedAt: new Date() },
    });
    const user = await db.user.findUniqueOrThrow({ where: { id: coach.id } });

    expect(
      await editAccount(db, {
        actorId: admin.id,
        userId: coach.id,
        version: user.updatedAt.toISOString(),
        name: "Camille Renommée",
        email: coach.email,
        role: "COACH",
      }),
    ).toMatchObject({ status: "updated" });
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });
  });
});

describe("the three states", () => {
  test("follow the password and the deactivation date, not the links", async () => {
    const admin = await member("ADMIN", "Alex Exemple");
    const waiting = await invited(admin.id);
    const resetting = await member("COACH", "Élodie Exemple");
    await newLink(admin.id, resetting.id);
    const gone = await member("COACH", "Zoé Exemple");
    await deactivate(admin.id, gone.id);

    const accounts = await allAccounts();

    expect(
      accounts.map(({ name, state, link }) => [name, state, Boolean(link)]),
    ).toEqual([
      // In French order: É comes before N.
      ["Alex Exemple", "active", false],
      ["Élodie Exemple", "active", true],
      ["Noa Exemple", "waiting", true],
      ["Zoé Exemple", "deactivated", false],
    ]);
    expect(waiting.status).toBe("created");
  });

  test("a link is shown as expired from the moment it expires", async () => {
    const admin = await member("ADMIN");
    const { userId, expiresAt } = await invited(admin.id);

    const before = new Date(expiresAt.getTime() - 1);

    expect((await findAccount(db, userId, before))?.link?.expired).toBe(false);
    expect((await findAccount(db, userId, expiresAt))?.link?.expired).toBe(
      true,
    );
  });

  test("a used link is not shown", async () => {
    const admin = await member("ADMIN");
    const { userId, url } = await invited(admin.id);

    await use(url);

    expect(await findAccount(db, userId)).toMatchObject({
      state: "active",
      link: null,
    });
  });

  test("no hash leaves the database", async () => {
    const admin = await member("ADMIN");
    await invited(admin.id);

    const text = JSON.stringify(await allAccounts());
    const token = await db.activationToken.findFirstOrThrow();

    expect(text).not.toContain("hashed:");
    expect(text).not.toContain(token.tokenHash);
  });

  test("finds nothing for an unknown account", async () => {
    expect(await findAccount(db, randomUUID())).toBeNull();
  });
});

describe("createAccountLink", () => {
  test("cancels the earlier link", async () => {
    const admin = await member("ADMIN");
    const first = await invited(admin.id);

    const second = await newLink(admin.id, first.userId);

    expect(second).toMatchObject({ status: "issued", kind: "activation" });
    expect(await use(first.url)).toBe(false);
    expect((await waysIn(first.userId)).unusedLinks).toBe(1);
    if (second.status === "issued") {
      expect(await use(second.url)).toBe(true);
    }
  });

  test("keeps the password and sessions of an active account until it is used", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    await openSession(coach.id);

    const result = await newLink(admin.id, coach.id);

    expect(result).toMatchObject({ status: "issued", kind: "reset" });
    expect(await waysIn(coach.id)).toEqual({
      sessions: 1,
      unusedLinks: 1,
      passwords: 1,
    });

    if (result.status === "issued") {
      expect(await use(result.url)).toBe(true);
    }
    expect(await waysIn(coach.id)).toEqual({
      sessions: 0,
      unusedLinks: 0,
      passwords: 1,
    });
  });

  test("leaves one working link when two are asked for at once", async () => {
    const admin = await member("ADMIN");
    const coach = await member();

    const results = await Promise.all([
      newLink(admin.id, coach.id),
      newLink(admin.id, coach.id),
    ]);

    const urls = results.flatMap((r) => (r.status === "issued" ? [r.url] : []));
    expect(urls).toHaveLength(2);
    const used = [];
    for (const url of urls) {
      used.push(await use(url));
    }
    expect(used.filter(Boolean)).toHaveLength(1);
  });

  // The activation holds the account's row and has not saved the password yet:
  // the link must be described by what is true once it has.
  test("asked for during an activation is a reset link", async () => {
    const admin = await member("ADMIN");
    const coach = await invited(admin.id);
    let pending: ReturnType<typeof newLink> | undefined;

    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${coach.userId} FOR UPDATE`;
      await tx.account.create({
        data: {
          userId: coach.userId,
          providerId: "credential",
          accountId: coach.userId,
          password: "hashed:new",
        },
      });
      pending = newLink(admin.id, coach.userId);
      await untilWaiting(1);
    });

    expect(await pending).toMatchObject({ status: "issued", kind: "reset" });
  });

  test("is refused for a deactivated or unknown account", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    await deactivate(admin.id, coach.id);

    expect(await newLink(admin.id, coach.id)).toEqual({
      status: "deactivated",
    });
    expect(await newLink(admin.id, randomUUID())).toEqual({
      status: "not-found",
    });
    expect(await db.activationToken.count()).toBe(0);
  });
});

describe("editAccount", () => {
  async function withEverything() {
    const admin = await member("ADMIN");
    const coach = await member();
    await openSession(coach.id);
    await newLink(admin.id, coach.id);
    return { admin, coach };
  }

  test("a new name ends nothing", async () => {
    const { admin, coach } = await withEverything();

    const result = await edit(admin.id, coach.id, { name: "Sacha Exemple" });

    expect(result).toEqual({
      status: "updated",
      accessEnded: false,
      allLinksCancelled: false,
    });
    expect(await findAccount(db, coach.id)).toMatchObject({
      name: "Sacha Exemple",
    });
    expect(await waysIn(coach.id)).toEqual({
      sessions: 1,
      unusedLinks: 1,
      passwords: 1,
    });
  });

  test.each([
    ["a new email", { email: "sacha@example.com" }],
    ["a promotion", { role: "ADMIN" }],
  ] as const)(
    "%s ends the sessions and links and keeps the password",
    async (_name, changes) => {
      const { admin, coach } = await withEverything();

      const result = await edit(admin.id, coach.id, changes);

      expect(result).toEqual({
        status: "updated",
        accessEnded: true,
        allLinksCancelled: false,
      });
      expect(await findAccount(db, coach.id)).toMatchObject(changes);
      expect(await waysIn(coach.id)).toEqual({
        sessions: 0,
        unusedLinks: 0,
        passwords: 1,
      });
    },
  );

  test("a link made for a coach cannot open the account once it is an admin", async () => {
    const admin = await member("ADMIN");
    const first = await invited(admin.id);

    await edit(admin.id, first.userId, { role: "ADMIN" });

    expect(await use(first.url)).toBe(false);
  });

  test("a demotion ends the sessions and links", async () => {
    const admin = await member("ADMIN");
    const other = await member("ADMIN");
    await openSession(other.id);

    expect(await demote(admin.id, other.id)).toEqual({
      status: "updated",
      accessEnded: true,
      allLinksCancelled: true,
    });
    expect((await waysIn(other.id)).sessions).toBe(0);
  });

  test("refuses the email of another account", async () => {
    const { admin, coach } = await withEverything();

    expect(await edit(admin.id, coach.id, { email: admin.email })).toEqual({
      status: "email-taken",
      deactivated: false,
    });
    expect((await waysIn(coach.id)).sessions).toBe(1);
  });

  test("a form loaded before another change overwrites nothing", async () => {
    const admin = await member("ADMIN");
    const other = await member("ADMIN");
    const version = await versionOf(other.id);
    await demote(admin.id, other.id);

    // The old form still says "ADMIN".
    const result = await editAccount(db, {
      actorId: admin.id,
      userId: other.id,
      version,
      name: "Old Form",
      email: other.email,
      role: "ADMIN",
    });

    expect(result).toEqual({ status: "stale" });
    expect(await findAccount(db, other.id)).toMatchObject({
      name: other.name,
      role: "COACH",
    });
  });

  test("a deactivation also makes an open form out of date", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    const version = await versionOf(coach.id);
    await deactivate(admin.id, coach.id);

    const result = await editAccount(db, {
      actorId: admin.id,
      userId: coach.id,
      version,
      name: coach.name,
      email: coach.email,
      role: "COACH",
    });

    expect(result).toEqual({ status: "stale" });
  });

  test("answers not-found for an unknown account", async () => {
    const admin = await member("ADMIN");

    expect(
      await editAccount(db, {
        actorId: admin.id,
        userId: randomUUID(),
        version: new Date().toISOString(),
        name: "X",
        email: "x@example.com",
        role: "COACH",
      }),
    ).toEqual({ status: "not-found" });
  });
});

describe("deactivation and reactivation", () => {
  test("deactivating removes every way in and keeps the account", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    await openSession(coach.id);
    const link = await newLink(admin.id, coach.id);

    expect(await deactivate(admin.id, coach.id)).toEqual({
      status: "deactivated",
      allLinksCancelled: false,
    });

    expect(await waysIn(coach.id)).toEqual({
      sessions: 0,
      unusedLinks: 0,
      passwords: 0,
    });
    expect(await findAccount(db, coach.id)).toMatchObject({
      state: "deactivated",
      email: coach.email,
      link: null,
    });
    if (link.status === "issued") {
      expect(await use(link.url)).toBe(false);
    }
  });

  test("reactivating brings back nothing from before", async () => {
    const admin = await member("ADMIN");
    const coach = await createAccount();
    const cookie = cookieOf(await sendSignIn(coach.email, coach.password));
    const link = await newLink(admin.id, coach.id);
    await deactivate(admin.id, coach.id);

    expect(await reactivate(admin.id, coach.id)).toEqual({
      status: "reactivated",
    });

    expect((await findAccount(db, coach.id))?.state).toBe("waiting");
    expect((await sendSignIn(coach.email, coach.password)).status).toBe(401);
    expect(await db.session.count()).toBe(0);
    expect(cookie).not.toBe("");
    expect(await hasAccess(cookie)).toBe(false);
    if (link.status === "issued") {
      expect(await use(link.url)).toBe(false);
    }
  });

  test("reactivating removes anything left on the deactivated account", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    // As if something had slipped through.
    await db.user.update({
      where: { id: coach.id },
      data: { deactivatedAt: new Date() },
    });
    await openSession(coach.id);

    await reactivate(admin.id, coach.id);

    expect(await waysIn(coach.id)).toEqual({
      sessions: 0,
      unusedLinks: 0,
      passwords: 0,
    });
  });

  test("reactivating an account that is not deactivated changes nothing", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    await openSession(coach.id);

    expect(await reactivate(admin.id, coach.id)).toEqual({
      status: "not-deactivated",
    });
    expect(await waysIn(coach.id)).toEqual({
      sessions: 1,
      unusedLinks: 0,
      passwords: 1,
    });
  });

  test("deactivating twice keeps the first date", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    await deactivate(admin.id, coach.id);
    const first = await db.user.findUniqueOrThrow({ where: { id: coach.id } });

    expect(await deactivate(admin.id, coach.id)).toEqual({
      status: "already-deactivated",
    });
    const second = await db.user.findUniqueOrThrow({ where: { id: coach.id } });
    expect(second.deactivatedAt).toEqual(first.deactivatedAt);
  });

  test("answers not-found for an unknown account", async () => {
    const admin = await member("ADMIN");

    expect(await deactivate(admin.id, randomUUID())).toEqual({
      status: "not-found",
    });
    expect(await reactivate(admin.id, randomUUID())).toEqual({
      status: "not-found",
    });
  });
});

describe("the last active admin", () => {
  test.each([
    ["demoted", demote],
    ["deactivated", deactivate],
  ] as const)("cannot be %s", async (_name, change) => {
    const admin = await member("ADMIN");
    await openSession(admin.id);

    expect(await change(admin.id, admin.id)).toEqual({ status: "last-admin" });

    expect(await activeAdmins()).toBe(1);
    expect((await waysIn(admin.id)).sessions).toBe(1);
  });

  test("does not count an invited admin who has no password yet", async () => {
    const admin = await member("ADMIN");
    const waiting = await invited(admin.id);
    await edit(admin.id, waiting.userId, { role: "ADMIN" });

    expect(await demote(admin.id, admin.id)).toEqual({ status: "last-admin" });
    expect(await deactivate(admin.id, admin.id)).toEqual({
      status: "last-admin",
    });
  });

  test("does not count a deactivated admin", async () => {
    const admin = await member("ADMIN");
    const other = await member("ADMIN");
    await deactivate(admin.id, other.id);

    expect(await demote(admin.id, admin.id)).toEqual({ status: "last-admin" });
  });

  test("an invited admin can be removed while another admin stays", async () => {
    const admin = await member("ADMIN");
    const waiting = await invited(admin.id);
    await edit(admin.id, waiting.userId, { role: "ADMIN" });

    expect(await deactivate(admin.id, waiting.userId)).toEqual({
      status: "deactivated",
      allLinksCancelled: false,
    });
  });

  test("can change their own name and email", async () => {
    const admin = await member("ADMIN");

    expect(
      await edit(admin.id, admin.id, { email: "admin@example.com" }),
    ).toMatchObject({ status: "updated" });
  });

  test.each([
    ["demoted", demote],
    ["deactivated", deactivate],
  ] as const)(
    "an admin may be %s by themselves while another stays",
    async (_name, change) => {
      const admin = await member("ADMIN");
      await member("ADMIN");

      const result = await change(admin.id, admin.id);

      expect(result.status).not.toBe("last-admin");
      expect(await activeAdmins()).toBe(1);
    },
  );
});

describe("an admin who has lost access can change nothing", () => {
  const actions = {
    addAccount: (actorId: string) => invite(actorId),
    editAccount: (actorId: string, userId: string) =>
      edit(actorId, userId, { role: "ADMIN" }),
    createAccountLink: newLink,
    deactivateAccount: deactivate,
    reactivateAccount: reactivate,
  };
  const losses: Record<string, (id: string) => Promise<unknown>> = {
    deactivated: (id) =>
      db.user.update({ where: { id }, data: { deactivatedAt: new Date() } }),
    demoted: (id) => db.user.update({ where: { id }, data: { role: "COACH" } }),
    // Deactivated then reactivated while the request was on its way.
    "without a password": (id) =>
      db.account.deleteMany({ where: { userId: id } }),
  };

  for (const [loss, lose] of Object.entries(losses)) {
    test.each(Object.entries(actions))(`%s, once ${loss}`, async (_n, run) => {
      const admin = await member("ADMIN");
      await member("ADMIN");
      const coach = await member();
      await lose(admin.id);
      const before = await allAccounts();

      expect(await run(admin.id, coach.id)).toEqual({ status: "forbidden" });

      expect(await allAccounts()).toEqual(before);
      expect(await db.activationToken.count()).toBe(0);
    });
  }
});

// Holds both admins' rows until both requests are waiting in the database, so
// that they are certainly in progress at the same moment.
async function atTheSameMoment<T>(
  lockedUserIds: string[],
  requests: (() => Promise<T>)[],
) {
  let pending: Promise<T[]> = Promise.resolve([]);
  await db.$transaction(
    async (tx) => {
      for (const id of lockedUserIds) {
        await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${id} FOR UPDATE`;
      }
      pending = Promise.all(requests.map((request) => request()));
      await untilWaiting(requests.length);
    },
    { timeout: 15_000 },
  );
  return pending;
}

describe("two admins at the same moment", () => {
  const rounds = 6;

  // Each case: what A asks for, what B asks for, and what the one that comes
  // second is told.
  const cases: [string, Change, Change, "each other" | "self", string][] = [
    ["demote each other", demote, demote, "each other", "forbidden"],
    [
      "deactivate each other",
      deactivate,
      deactivate,
      "each other",
      "forbidden",
    ],
    [
      "demote and deactivate each other",
      demote,
      deactivate,
      "each other",
      "forbidden",
    ],
    ["both demote themselves", demote, demote, "self", "last-admin"],
    [
      "both deactivate themselves",
      deactivate,
      deactivate,
      "self",
      "last-admin",
    ],
    [
      "demote and deactivate themselves",
      demote,
      deactivate,
      "self",
      "last-admin",
    ],
  ];

  test.each(cases)(
    "who %s: one admin always remains",
    async (_name, first, second, targets, refusal) => {
      for (let round = 0; round < rounds; round += 1) {
        await emptyDatabase(db);
        const a = await member("ADMIN");
        const b = await member("ADMIN");
        const [targetOfA, targetOfB] =
          targets === "self" ? [a.id, b.id] : [b.id, a.id];

        const results = await atTheSameMoment(
          [a.id, b.id],
          [() => first(a.id, targetOfA), () => second(b.id, targetOfB)],
        );

        const statuses = results.map((result) => result.status);
        expect(statuses.filter((status) => status === refusal)).toHaveLength(1);
        expect(
          statuses.filter((s) => s === "updated" || s === "deactivated"),
        ).toHaveLength(1);
        expect(await activeAdmins()).toBe(1);
      }
    },
    60_000,
  );
});

describe("a change while the person is activating", () => {
  const rounds = 8;

  // The admin's change is saved after the first check of the link, while the
  // password is being hashed.
  async function activateWith(url: string, change: () => Promise<unknown>) {
    return setPasswordFromLink(
      db,
      { token: tokenOf(url), password: "a-new-password" },
      async (password) => {
        await change();
        return fakeHash(password);
      },
    );
  }

  test.each([
    ["deactivated", deactivate],
    ["given a new link", newLink],
  ] as const)("%s: the old link sets no password", async (_name, change) => {
    const admin = await member("ADMIN");
    const { userId, url } = await invited(admin.id);

    const done = await activateWith(url, () => change(admin.id, userId));

    expect(done).toBe(false);
    expect((await waysIn(userId)).passwords).toBe(0);
  });

  test("deactivated and then reactivated: the old link stays dead", async () => {
    const admin = await member("ADMIN");
    const { userId, url } = await invited(admin.id);

    const done = await activateWith(url, async () => {
      await deactivate(admin.id, userId);
      await reactivate(admin.id, userId);
    });

    expect(done).toBe(false);
    expect((await waysIn(userId)).passwords).toBe(0);
  });

  test("deactivation sent at the same moment always leaves no way in", async () => {
    const admin = await member("ADMIN");
    for (let round = 0; round < rounds; round += 1) {
      const { userId, url } = await invited(
        admin.id,
        `round-${round}@example.com`,
      );

      await Promise.all([use(url), deactivate(admin.id, userId)]);

      expect(await waysIn(userId)).toEqual({
        sessions: 0,
        unusedLinks: 0,
        passwords: 0,
      });
    }
  });

  test("a new link sent at the same moment always stays the only one", async () => {
    const admin = await member("ADMIN");
    for (let round = 0; round < rounds; round += 1) {
      const { userId, url } = await invited(
        admin.id,
        `round-${round}@example.com`,
      );

      const [activated, link] = await Promise.all([
        use(url),
        newLink(admin.id, userId),
      ]);

      expect(await waysIn(userId)).toMatchObject({
        unusedLinks: 1,
        passwords: activated ? 1 : 0,
      });
      // The link says what it is for, as things were when it was made.
      expect(link).toMatchObject({ status: "issued" });
    }
  });
});

describe("a change sent while the person is signing in", () => {
  const rounds = 6;

  test.each<[string, Change]>([
    ["a deactivation", deactivate],
    [
      "a new email",
      (actorId, userId) =>
        edit(actorId, userId, { email: `moved-${userId}@example.com` }),
    ],
  ])(
    "%s at the same moment leaves no session",
    async (_name, change) => {
      const admin = await member("ADMIN");
      for (let round = 0; round < rounds; round += 1) {
        const coach = await createAccount();

        await Promise.all([
          sendSignIn(coach.email, coach.password, {
            ip: `198.18.1.${round + 1}`,
          }),
          // Landing at a different point of the sign-in each round.
          new Promise((resolve) => setTimeout(resolve, round * 15)).then(() =>
            change(admin.id, coach.id),
          ),
        ]);

        expect((await waysIn(coach.id)).sessions).toBe(0);
      }
    },
    60_000,
  );

  test("a password reset at the same moment leaves no session", async () => {
    const admin = await member("ADMIN");
    for (let round = 0; round < rounds; round += 1) {
      const coach = await createAccount();
      const link = await newLink(admin.id, coach.id);
      if (link.status !== "issued") {
        throw new Error(link.status);
      }

      await Promise.all([
        sendSignIn(coach.email, coach.password, {
          ip: `198.18.2.${round + 1}`,
        }),
        new Promise((resolve) => setTimeout(resolve, round * 15)).then(() =>
          use(link.url),
        ),
      ]);

      expect((await waysIn(coach.id)).sessions).toBe(0);
    }
  }, 60_000);
});

// An admin sees the links they create, and could keep one for later. Who made a
// link is not recorded, so removing an admin cancels all of them.
describe("removing an admin", () => {
  const removals = [
    ["deactivated", deactivate],
    ["demoted", demote],
  ] as const;

  test.each(removals)(
    "a link they made for another admin stops working once they are %s",
    async (_name, remove) => {
      const removed = await member("ADMIN");
      const target = await member("ADMIN");
      const kept = await newLink(removed.id, target.id);
      if (kept.status !== "issued") {
        throw new Error(kept.status);
      }

      expect(await remove(target.id, removed.id)).toMatchObject({
        allLinksCancelled: true,
      });

      expect(await use(kept.url)).toBe(false);
      expect(
        await db.account.findFirstOrThrow({ where: { userId: target.id } }),
      ).toMatchObject({ password: "hashed:old" });
    },
  );

  test.each(removals)(
    "cancels every pending link when an admin is %s by themselves",
    async (_name, remove) => {
      const admin = await member("ADMIN");
      await member("ADMIN");
      const invitation = await invited(admin.id);
      const coach = await member();
      await newLink(admin.id, coach.id);

      expect(await remove(admin.id, admin.id)).toMatchObject({
        allLinksCancelled: true,
      });

      expect(await db.activationToken.count({ where: { usedAt: null } })).toBe(
        0,
      );
      expect(await use(invitation.url)).toBe(false);
    },
  );

  test.each(removals)(
    "keeps the used links as history when an admin is %s",
    async (_name, remove) => {
      const admin = await member("ADMIN");
      const removed = await member("ADMIN");
      const invitation = await invited(admin.id);
      await use(invitation.url);

      await remove(admin.id, removed.id);

      expect(
        await db.activationToken.count({ where: { usedAt: { not: null } } }),
      ).toBe(1);
    },
  );

  // Nobody here could have made a link, or loses the right to manage accounts.
  const harmless: [string, (adminId: string) => Promise<unknown>][] = [
    ["deactivating a coach", async (a) => deactivate(a, (await member()).id)],
    [
      "demoting an admin who never activated",
      async (a) => {
        const { userId } = await invited(a, "second@example.com");
        await edit(a, userId, { role: "ADMIN" });
        return demote(a, userId);
      },
    ],
    [
      "deactivating an admin who never activated",
      async (a) => {
        const { userId } = await invited(a, "second@example.com");
        await edit(a, userId, { role: "ADMIN" });
        return deactivate(a, userId);
      },
    ],
    [
      "renaming an admin",
      async (a) => edit(a, (await member("ADMIN")).id, { name: "Autre" }),
    ],
    [
      "changing an admin's email",
      async (a) =>
        edit(a, (await member("ADMIN")).id, { email: "moved@example.com" }),
    ],
    [
      "promoting a coach",
      async (a) => edit(a, (await member()).id, { role: "ADMIN" }),
    ],
    ["a refused removal of the last admin", async (a) => deactivate(a, a)],
  ];

  test.each(harmless)("%s keeps other pending links", async (_name, change) => {
    const admin = await member("ADMIN");
    const invitation = await invited(admin.id);

    const result = await change(admin.id);

    expect(result).not.toMatchObject({ allLinksCancelled: true });
    expect(await use(invitation.url)).toBe(true);
  });

  test("a link asked for at the same moment never survives", async () => {
    for (let round = 0; round < 8; round += 1) {
      await emptyDatabase(db);
      const removed = await member("ADMIN");
      const target = await member("ADMIN");

      await Promise.all([
        newLink(removed.id, target.id),
        deactivate(target.id, removed.id),
      ]);

      // Made first and cancelled, or refused: never left working.
      expect((await waysIn(target.id)).unusedLinks).toBe(0);
    }
  }, 60_000);

  // The removal has cancelled the link and is not saved yet: the activation must
  // wait for it, then find the link gone.
  test("a kept link used while the removal is being saved sets nothing", async () => {
    const removed = await member("ADMIN");
    const target = await member("ADMIN");
    const kept = await newLink(removed.id, target.id);
    if (kept.status !== "issued") {
      throw new Error(kept.status);
    }
    let pending: Promise<boolean> | undefined;

    await db.$transaction(async (tx) => {
      await tx.activationToken.deleteMany({ where: { usedAt: null } });
      pending = use(kept.url);
      await untilWaiting(1);
    });

    expect(await pending).toBe(false);
  });
});

describe("the accounts list page", () => {
  const account = (name: string, role: "ADMIN" | "COACH" = "COACH") =>
    db.user.create({
      data: { name, email: `${randomUUID()}@example.com`, role },
    });

  test("reads two rows at a time in name order without a duplicate", async () => {
    for (const name of ["Élodie", "Alpha", "Zoé", "Bruno", "Camille"]) {
      await account(name);
    }

    const first = await readAccountsPages(
      db,
      parseAccountFilters({}),
      1,
      null,
      2,
    );
    expect(first.items.map(({ name }) => name)).toEqual(["Alpha", "Bruno"]);
    expect(first.pages).toBe(1);
    const cursor = decodePageCursor(first.nextCursor, 1);
    expect(cursor).not.toBeNull();

    const second = await readAccountsPages(
      db,
      parseAccountFilters({}),
      1,
      cursor,
      2,
    );
    expect(second.items.map(({ name }) => name)).toEqual(["Camille", "Élodie"]);

    const downloaded = [...first.items, ...second.items].map(({ id }) => id);
    expect(new Set(downloaded).size).toBe(downloaded.length);
  });

  test("searches names and emails, and filters by role and state", async () => {
    await account("Noa Exemple");
    await db.user.create({
      data: {
        name: "Aline Autre",
        email: `aline-${randomUUID()}@example.com`,
        role: "ADMIN",
        deactivatedAt: new Date(),
      },
    });

    const byName = await readAccountsPages(
      db,
      parseAccountFilters({ q: "noa" }),
    );
    expect(byName.items.map(({ name }) => name)).toEqual(["Noa Exemple"]);

    // The active list never reads the deactivated account.
    const byEmail = await readAccountsPages(
      db,
      parseAccountFilters({ q: "@example.com" }),
    );
    expect(byEmail.items.map(({ name }) => name)).toEqual(["Noa Exemple"]);

    const admins = await readAccountsPages(
      db,
      parseAccountFilters({ role: "ADMIN", state: "all" }),
    );
    expect(admins.items.map(({ name }) => name)).toEqual(["Aline Autre"]);

    const deactivated = await readAccountsPages(
      db,
      parseAccountFilters({ state: "deactivated" }),
    );
    expect(deactivated.items.map(({ name }) => name)).toEqual(["Aline Autre"]);

    const all = await readAccountsPages(
      db,
      parseAccountFilters({ state: "all" }),
    );
    expect(all.items.map(({ name }) => name).sort()).toEqual(
      ["Aline Autre", "Noa Exemple"].sort(),
    );
  });
});
