// The team rules on a real PostgreSQL: the admin's actions, and what only the
// database can refuse (docs/DECISIONS.md, 034). `prisma migrate diff` does not
// see the check constraint or the expression index, so these tests are what
// notices them missing.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import { decodePageCursor } from "@/lib/core/pagination";
import {
  createTeam as addTeam,
  findTeam,
  findTeamSummary,
  linkAccount,
  listActiveTeamsForAccount,
  listLinkableAccounts,
  parseTeamFilters,
  readTeamAccountsPages,
  readTeamsPages,
  renameTeam,
  setTeamDeactivated,
  unlinkAccount,
} from "@/lib/teams/teams";
import {
  createCoach,
  createReservation,
  createTeam,
} from "../../../tests/support/costume-records";
import { refusalOf } from "../../../tests/support/database-refusal";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

// An account that can be linked: the password is fake, only its presence
// matters outside the sign-in tests.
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
      password: "hashed:test",
    },
  });
  return { id, email, name, role };
}

const versionOf = async (teamId: string) =>
  (await findTeam(db, teamId))?.version ?? "";

const insertTeam = (name: string) =>
  refusalOf(
    () => db.$executeRaw`
      INSERT INTO "Team" ("id", "name", "updatedAt")
      VALUES (${randomUUID()}, ${name}, now())`,
  );

// Another admin's transaction holds the name, uncommitted: a read cannot see
// it, so only the unique index can decide. This is the race the advisory lock
// and the P2002 fallback are there for.
async function holdName(name: string) {
  let inserted = () => {};
  const hasInserted = new Promise<void>((resolve) => {
    inserted = resolve;
  });
  const holding = db.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO "Team" ("id", "name", "updatedAt")
      VALUES (${randomUUID()}, ${name}, now())`;
    inserted();
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  await hasInserted;
  return holding;
}

describe("the database's team rules", () => {
  test.each([
    ["empty", ""],
    ["only spaces", "   "],
    ["a no-break space", "\u00A0"],
    ["invisible characters", "\u200B"],
    ["two spaces", "Poussines  pirates"],
    ["a trailing space", "Poussines "],
    ["a decomposed accent", "Poussine\u0301s"],
    ["more than 100 characters", "a".repeat(101)],
  ])("refuses a name that is %s", async (_case, name) => {
    expect(await insertTeam(name)).toBe("23514 Team_name_check");
  });

  test("refuses a name already used, ignoring case and accents", async () => {
    expect(await insertTeam("Poussines")).toBe("accepted");

    for (const name of ["Poussines", "POUSSINES", "Poussînes", "Poussinés"]) {
      expect(await insertTeam(name)).toBe("23505 Team_name_key");
    }
  });

  test("keeps a reservation's name when its team is renamed or deactivated", async () => {
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    const reservation = await createReservation(db, coach.id, {
      teamName: team.name,
    });

    await renameTeam(db, { teamId: team.id, name: "Poussines étoiles" });
    await setTeamDeactivated(db, { teamId: team.id, deactivated: true });

    expect(
      await db.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
        select: { teamId: true, teamName: true },
      }),
    ).toEqual({ teamId: team.id, teamName: "Poussines" });
  });

  test("a team with a reservation cannot be deleted", async () => {
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    await createReservation(db, coach.id, { teamName: team.name });

    expect(
      await refusalOf(() => db.team.delete({ where: { id: team.id } })),
    ).toBe("23001 Reservation_teamId_fkey");
  });
});

describe("what an admin does with teams", () => {
  test("creates a team and counts its active accounts", async () => {
    const first = await createCoach(db);
    const second = await createCoach(db);
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [first.id, second.id],
    });

    expect(team.name).toBe("Poussines");
    const page = await readTeamsPages(db, { search: "", state: "all" });
    expect(page.items).toEqual([
      {
        id: team.id,
        name: "Poussines",
        deactivated: false,
        accountCount: 2,
      },
    ]);
  });

  test("refuses a name already used, and says whether that team is active", async () => {
    const active = await createTeam(db, { name: "Poussines" });
    const inactive = await createTeam(db, { name: "Benjamins" });
    await setTeamDeactivated(db, { teamId: inactive.id, deactivated: true });

    expect(await addTeam(db, { name: "POUSSINES" })).toEqual({
      status: "name-taken",
      deactivated: false,
      teamId: active.id,
    });
    expect(await addTeam(db, { name: "Bénjamins" })).toEqual({
      status: "name-taken",
      deactivated: true,
      teamId: inactive.id,
    });
  });

  test("a name taken between the check and the write is refused, not a failure", async () => {
    const name = `Équipe ${randomUUID()}`;

    const holding = await holdName(name);
    const result = await addTeam(db, { name });
    await holding;

    expect(result).toMatchObject({ status: "name-taken" });
    expect(await db.team.count({ where: { name } })).toBe(1);
  });

  test("a rename onto a name taken during the check is refused too", async () => {
    const target = `Équipe ${randomUUID()}`;
    const team = await createTeam(db, { name: `Équipe ${randomUUID()}` });

    const holding = await holdName(target);
    const result = await renameTeam(db, { teamId: team.id, name: target });
    await holding;

    expect(result).toMatchObject({ status: "name-taken" });
    expect(
      await db.team.findUniqueOrThrow({ where: { id: team.id } }),
    ).toMatchObject({ name: team.name });
  });

  test("a database refusal that is not a name clash still fails loudly", async () => {
    // The check constraint refuses this name: only the unique index is a race.
    await expect(
      addTeam(db, { name: `Équipe ${randomUUID()}\u200B` }),
    ).rejects.toThrow();
    const team = await createTeam(db, { name: `Équipe ${randomUUID()}` });
    await expect(
      renameTeam(db, { teamId: team.id, name: `${team.name}\u200B` }),
    ).rejects.toThrow();
  });

  test("counts the active accounts that can book, coaches and admins alike", async () => {
    const coach = await createCoach(db);
    const deactivated = await createCoach(db);
    const promoted = await createCoach(db);
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id, deactivated.id, promoted.id],
    });
    await db.user.update({
      where: { id: deactivated.id },
      data: { deactivatedAt: new Date() },
    });
    await db.user.update({
      where: { id: promoted.id },
      data: { role: "ADMIN" },
    });

    // An admin can book for a team like a coach (docs/DECISIONS.md, 049).
    const page = await readTeamsPages(db, { search: "", state: "all" });
    expect(page.items).toEqual([
      {
        id: team.id,
        name: "Poussines",
        deactivated: false,
        accountCount: 2,
      },
    ]);
  });

  test("renames a team, and refuses a name another team uses", async () => {
    const first = await createTeam(db, { name: "Poussines" });
    const second = await createTeam(db, { name: "Benjamins" });

    expect(
      await renameTeam(db, { teamId: first.id, name: "Poussines étoiles" }),
    ).toEqual({ status: "renamed" });
    // Changing only the case of its own name is not a conflict.
    expect(
      await renameTeam(db, { teamId: first.id, name: "POUSSINES ÉTOILES" }),
    ).toEqual({ status: "renamed" });
    expect(
      await renameTeam(db, { teamId: second.id, name: "Poussines étoiles" }),
    ).toEqual({
      status: "name-taken",
      deactivated: false,
      teamId: first.id,
    });
    expect(
      await renameTeam(db, { teamId: randomUUID(), name: "Minimes" }),
    ).toEqual({ status: "not-found" });
  });

  test("deactivates and reactivates a team, and offers only active ones", async () => {
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });

    expect(
      await setTeamDeactivated(db, { teamId: team.id, deactivated: true }),
    ).toEqual({ status: "deactivated" });
    expect(
      await setTeamDeactivated(db, { teamId: team.id, deactivated: true }),
    ).toEqual({ status: "already-deactivated" });
    expect(await listActiveTeamsForAccount(db, coach.id)).toEqual([]);
    const deactivatedPage = await readTeamsPages(db, {
      search: "",
      state: "deactivated",
    });
    expect(deactivatedPage.items).toContainEqual({
      id: team.id,
      name: "Poussines",
      deactivated: true,
      accountCount: 1,
    });

    expect(
      await setTeamDeactivated(db, { teamId: team.id, deactivated: false }),
    ).toEqual({ status: "reactivated" });
    expect(await listActiveTeamsForAccount(db, coach.id)).toEqual([
      { id: team.id, name: "Poussines" },
    ]);
    expect(
      await setTeamDeactivated(db, { teamId: team.id, deactivated: false }),
    ).toEqual({ status: "not-deactivated" });
    expect(
      await setTeamDeactivated(db, {
        teamId: randomUUID(),
        deactivated: true,
      }),
    ).toEqual({ status: "not-found" });
  });
});

describe("linking coaches from a team", () => {
  test("the detail lists its coaches and the options offer every active coach who is not linked", async () => {
    const linked = await member("COACH", "Zoé Exemple");
    const free = await member("COACH", "Ana Exemple");
    const deactivated = await member("COACH", "Élodie Exemple");
    const waiting = await createCoach(db);
    const admin = await member("ADMIN", "Alex Exemple");
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [linked.id],
    });
    await createTeam(db, {
      name: "Benjamins",
      coachIds: [linked.id],
    });
    await db.user.update({
      where: { id: deactivated.id },
      data: { deactivatedAt: new Date() },
    });

    const detail = await findTeam(db, team.id);
    expect(detail).toMatchObject({
      id: team.id,
      name: "Poussines",
      deactivated: false,
    });
    expect(detail?.accounts.map(({ id }) => id)).toEqual([linked.id]);
    expect(detail?.accounts[0]?.teams.map(({ name }) => name)).toEqual([
      "Benjamins",
      "Poussines",
    ]);
    expect(detail?.version).toBe(await versionOf(team.id));

    // The options offer every active account, an admin included (049).
    expect(
      (await listLinkableAccounts(db, team.id)).map(({ id }) => id),
    ).toEqual([admin.id, free.id, waiting.id]);
    expect(
      (await listLinkableAccounts(db, team.id)).map(({ id }) => id),
    ).not.toContain(linked.id);
    expect(
      (await listLinkableAccounts(db, team.id)).map(({ id }) => id),
    ).not.toContain(deactivated.id);
  });

  test("a linked account deactivated later stays listed, marked as deactivated", async () => {
    const coach = await member("COACH", "Zoé Exemple");
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    await db.user.update({
      where: { id: coach.id },
      data: { deactivatedAt: new Date() },
    });

    const detail = await findTeam(db, team.id);
    expect(
      detail?.accounts.map(({ id, deactivated }) => ({ id, deactivated })),
    ).toEqual([{ id: coach.id, deactivated: true }]);
    // The team still lists the link, but the teams list counts active accounts.
    const page = await readTeamsPages(db, { search: "", state: "active" });
    expect(page.items).toContainEqual({
      id: team.id,
      name: "Poussines",
      deactivated: false,
      accountCount: 0,
    });
  });

  test("an admin links an active coach, and the team's version moves", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, { name: "Poussines" });
    const before = await versionOf(team.id);

    expect(
      await linkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: coach.id,
        version: before,
      }),
    ).toMatchObject({ status: "linked" });

    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });
    expect(await versionOf(team.id)).not.toBe(before);
  });

  test("links a coach who has not activated their account yet", async () => {
    const admin = await member("ADMIN");
    const waiting = await createCoach(db);
    const team = await createTeam(db, { name: "Poussines" });
    const before = await versionOf(team.id);

    expect(
      await linkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: waiting.id,
        version: before,
      }),
    ).toMatchObject({ status: "linked" });
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: waiting.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });
    expect(await versionOf(team.id)).not.toBe(before);
  });

  test("an admin is linked to a team like a coach", async () => {
    const actor = await member("ADMIN");
    const admin = await member("ADMIN", "Alex Exemple");
    const team = await createTeam(db, { name: "Poussines" });
    const before = await versionOf(team.id);

    expect(
      await linkAccount(db, {
        actorId: actor.id,
        teamId: team.id,
        userId: admin.id,
        version: before,
      }),
    ).toMatchObject({ status: "linked" });
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: admin.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });
    expect(await versionOf(team.id)).not.toBe(before);
  });

  test.each([
    ["an unknown account", "unknown", "account-unavailable"],
    ["a deactivated account", "deactivated", "account-unavailable"],
    ["an account already linked", "linked", "already-linked"],
  ] as const)("refuses %s, and writes nothing", async (_case, kind, status) => {
    const actor = await member("ADMIN");
    const team = await createTeam(db, { name: `Équipe ${randomUUID()}` });
    let userId: string = randomUUID();
    if (kind === "deactivated") {
      const coach = await member();
      await db.user.update({
        where: { id: coach.id },
        data: { deactivatedAt: new Date() },
      });
      userId = coach.id;
    } else if (kind === "linked") {
      const coach = await member();
      await db.user.update({
        where: { id: coach.id },
        data: { teams: { connect: { id: team.id } } },
      });
      userId = coach.id;
    }
    const linkedBefore = await db.team.findUniqueOrThrow({
      where: { id: team.id },
      select: { coaches: { select: { id: true } } },
    });
    const currentVersion = await versionOf(team.id);

    expect(
      await linkAccount(db, {
        actorId: actor.id,
        teamId: team.id,
        userId,
        version: currentVersion,
      }),
    ).toEqual({ status });
    expect(
      await db.team.findUniqueOrThrow({
        where: { id: team.id },
        select: { coaches: { select: { id: true } } },
      }),
    ).toEqual(linkedBefore);
    expect(await versionOf(team.id)).toBe(currentVersion);
  });

  test("refuses an unknown or deactivated team, a stale screen and another actor", async () => {
    const admin = await member("ADMIN");
    const otherAdmin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, { name: "Poussines" });
    const version = await versionOf(team.id);

    expect(
      await linkAccount(db, {
        actorId: admin.id,
        teamId: randomUUID(),
        userId: coach.id,
        version,
      }),
    ).toEqual({ status: "not-found" });
    expect(
      await linkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: coach.id,
        version: "2020-01-01T00:00:00.000Z",
      }),
    ).toEqual({ status: "stale" });
    expect(
      await linkAccount(db, {
        actorId: coach.id,
        teamId: team.id,
        userId: otherAdmin.id,
        version,
      }),
    ).toEqual({ status: "forbidden" });
    expect(
      await linkAccount(db, {
        actorId: otherAdmin.id,
        teamId: team.id,
        userId: coach.id,
        version,
      }),
    ).toMatchObject({ status: "linked" });

    const inactive = await createTeam(db, { name: "Minimes" });
    await setTeamDeactivated(db, { teamId: inactive.id, deactivated: true });
    expect(
      await linkAccount(db, {
        actorId: admin.id,
        teamId: inactive.id,
        userId: (await member()).id,
        version: await versionOf(inactive.id),
      }),
    ).toEqual({ status: "team-inactive" });
  });

  test("an admin unlinks a coach, after a stale screen is refused", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    const version = await versionOf(team.id);

    await renameTeam(db, { teamId: team.id, name: "Poussines étoiles" });
    expect(
      await unlinkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: coach.id,
        version,
      }),
    ).toEqual({ status: "stale" });
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });

    expect(
      await unlinkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: coach.id,
        version: await versionOf(team.id),
      }),
    ).toMatchObject({ status: "unlinked" });
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [] });

    expect(
      await unlinkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: coach.id,
        version: await versionOf(team.id),
      }),
    ).toEqual({ status: "not-linked" });
  });

  test("unlinks from a deactivated team, and refuses an unknown team or actor", async () => {
    const admin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    await setTeamDeactivated(db, { teamId: team.id, deactivated: true });
    const version = await versionOf(team.id);

    expect(
      await unlinkAccount(db, {
        actorId: coach.id,
        teamId: team.id,
        userId: coach.id,
        version,
      }),
    ).toEqual({ status: "forbidden" });
    expect(
      await unlinkAccount(db, {
        actorId: admin.id,
        teamId: randomUUID(),
        userId: coach.id,
        version,
      }),
    ).toEqual({ status: "not-found" });
    expect(
      await unlinkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: coach.id,
        version,
      }),
    ).toMatchObject({ status: "unlinked" });
  });

  test("two admins linking the same coach at once get one link and one refusal", async () => {
    const admin = await member("ADMIN");
    const otherAdmin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, { name: "Poussines" });
    const version = await versionOf(team.id);

    const results = await Promise.all([
      linkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: coach.id,
        version,
      }),
      linkAccount(db, {
        actorId: otherAdmin.id,
        teamId: team.id,
        userId: coach.id,
        version,
      }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "linked",
      "stale",
    ]);
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [{ id: team.id }] });
  });

  test("two admins unlinking the same coach at once get one removal and one refusal", async () => {
    const admin = await member("ADMIN");
    const otherAdmin = await member("ADMIN");
    const coach = await member();
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    const version = await versionOf(team.id);

    const results = await Promise.all([
      unlinkAccount(db, {
        actorId: admin.id,
        teamId: team.id,
        userId: coach.id,
        version,
      }),
      unlinkAccount(db, {
        actorId: otherAdmin.id,
        teamId: team.id,
        userId: coach.id,
        version,
      }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "stale",
      "unlinked",
    ]);
    expect(
      await db.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { teams: { select: { id: true } } },
      }),
    ).toEqual({ teams: [] });
  });
});

describe("the teams list pages", () => {
  test("reads two teams at a time in name order without a duplicate", async () => {
    for (const name of ["Équipe E", "Équipe A", "Équipe C", "Équipe B"]) {
      await createTeam(db, { name });
    }

    const first = await readTeamsPages(db, parseTeamFilters({}), 1, null, 2);
    expect(first.items.map(({ name }) => name)).toEqual([
      "Équipe A",
      "Équipe B",
    ]);
    const cursor = decodePageCursor(first.nextCursor, 1);
    expect(cursor).not.toBeNull();

    const second = await readTeamsPages(db, parseTeamFilters({}), 1, cursor, 2);
    expect(second.items.map(({ name }) => name)).toEqual([
      "Équipe C",
      "Équipe E",
    ]);
    const downloaded = [...first.items, ...second.items].map(({ id }) => id);
    expect(new Set(downloaded).size).toBe(downloaded.length);
  });

  test("counts the team's active accounts and reservations", async () => {
    const active = await createCoach(db);
    const inactive = await createCoach(db);
    await db.user.update({
      where: { id: inactive.id },
      data: { deactivatedAt: new Date() },
    });
    const team = await createTeam(db, {
      name: "Poussines comptes",
      coachIds: [active.id, inactive.id],
    });
    await createReservation(db, active.id, { teamName: team.name });

    const page = await readTeamsPages(db, parseTeamFilters({}));
    expect(page.items).toMatchObject([
      {
        id: team.id,
        accountCount: 1,
      },
    ]);
    // The header counts every linked account, as the section lists them, names
    // how many are deactivated, and counts every reservation the team made
    // (docs/DECISIONS.md, 047).
    expect(await findTeamSummary(db, team.id)).toMatchObject({
      accountCount: 2,
      deactivatedAccountCount: 1,
      reservationCount: 1,
    });
    expect(await findTeam(db, team.id)).toMatchObject({
      accountCount: 2,
      deactivatedAccountCount: 1,
      reservationCount: 1,
    });
  });

  test("searches by name and filters by state", async () => {
    const active = await createTeam(db, { name: "Poussines étoiles" });
    const inactive = await createTeam(db, { name: "Benjamins arrêtés" });
    await setTeamDeactivated(db, { teamId: inactive.id, deactivated: true });

    const search = await readTeamsPages(
      db,
      parseTeamFilters({ q: "poussines" }),
    );
    expect(search.items.map(({ id }) => id)).toEqual([active.id]);

    const deactivated = await readTeamsPages(
      db,
      parseTeamFilters({ state: "deactivated" }),
    );
    expect(deactivated.items.map(({ id }) => id)).toEqual([inactive.id]);

    // Without a state, the list never reads the deactivated team.
    const byDefault = await readTeamsPages(
      db,
      parseTeamFilters({ q: "arrêtés" }),
    );
    expect(byDefault.items).toEqual([]);
  });
});

describe("a team's coaches pages", () => {
  test("reads two members at a time, in name order, and keeps a deactivated one", async () => {
    const team = await createTeam(db, { name: "Poussines tests" });
    const coach = (name: string, deactivated = false) =>
      db.user.create({
        data: {
          name,
          email: `coach-${randomUUID()}@example.com`,
          deactivatedAt: deactivated ? new Date() : null,
          teams: { connect: { id: team.id } },
        },
      });
    await coach("Élodie");
    await coach("Alpha");
    await coach("Zoé");
    await coach("Bruno", true);

    const first = await readTeamAccountsPages(
      db,
      { teamId: team.id },
      1,
      null,
      2,
    );
    expect(first.items.map(({ name }) => name)).toEqual(["Alpha", "Bruno"]);
    const cursor = decodePageCursor(first.nextCursor, 1);
    const second = await readTeamAccountsPages(
      db,
      { teamId: team.id },
      1,
      cursor,
      2,
    );
    expect(second.items.map(({ name }) => name)).toEqual(["Élodie", "Zoé"]);
    expect(second.items.some(({ deactivated }) => deactivated)).toBe(false);

    // The list has no search: the two pages hold every linked account,
    // deactivated ones included (docs/DECISIONS.md, 064).
    const every = await readTeamAccountsPages(
      db,
      { teamId: team.id },
      2,
      null,
      2,
    );
    expect(
      every.items.map(({ name, deactivated }) => ({ name, deactivated })),
    ).toEqual([
      { name: "Alpha", deactivated: false },
      { name: "Bruno", deactivated: true },
      { name: "Élodie", deactivated: false },
      { name: "Zoé", deactivated: false },
    ]);
    expect(await findTeamSummary(db, team.id)).toMatchObject({
      id: team.id,
      name: "Poussines tests",
    });
  });
});
