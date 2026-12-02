// The team rules on a real PostgreSQL: the admin's actions, and what only the
// database can refuse (docs/DECISIONS.md, 034). `prisma migrate diff` does not
// see the check constraint or the expression index, so these tests are what
// notices them missing.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import {
  createTeam as addTeam,
  listActiveTeams,
  listActiveTeamsForCoach,
  listTeams,
  renameTeam,
  setTeamDeactivated,
} from "@/lib/teams/teams";
import {
  createCoach,
  createReservation,
  createTeam,
} from "../../../tests/support/costume-records";
import { refusalOf } from "../../../tests/support/database-refusal";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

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
  test("creates a team and lists it with its coaches", async () => {
    const first = await createCoach(db);
    const second = await createCoach(db);
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [first.id, second.id],
    });

    expect(team.name).toBe("Poussines");
    expect(await listTeams(db)).toEqual([
      { id: team.id, name: "Poussines", deactivated: false, coachCount: 2 },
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

  test("counts only the coaches who can book", async () => {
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

    expect(await listTeams(db)).toEqual([
      { id: team.id, name: "Poussines", deactivated: false, coachCount: 1 },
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
    const other = await createCoach(db);
    const team = await createTeam(db, {
      name: "Poussines",
      coachIds: [coach.id],
    });
    const foreign = await createTeam(db, {
      name: "Minimes",
      coachIds: [other.id],
    });

    expect(
      await setTeamDeactivated(db, { teamId: team.id, deactivated: true }),
    ).toEqual({ status: "deactivated" });
    expect(
      await setTeamDeactivated(db, { teamId: team.id, deactivated: true }),
    ).toEqual({ status: "already-deactivated" });
    expect(await listActiveTeams(db)).toEqual([
      { id: foreign.id, name: "Minimes" },
    ]);
    expect(await listActiveTeamsForCoach(db, coach.id)).toEqual([]);
    expect(await listTeams(db)).toContainEqual({
      id: team.id,
      name: "Poussines",
      deactivated: true,
      coachCount: 1,
    });

    expect(
      await setTeamDeactivated(db, { teamId: team.id, deactivated: false }),
    ).toEqual({ status: "reactivated" });
    expect(await listActiveTeamsForCoach(db, coach.id)).toEqual([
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
