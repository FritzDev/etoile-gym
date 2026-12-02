// The teams (« Équipes ») a coach books for. Admins keep the list and attach
// teams to coaches; teams are deactivated, never deleted, because reservations
// point to them (docs/DECISIONS.md, 034). Server only. The Server Actions check
// the session and the role and validate the input before calling these.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

type Client = PrismaClient | Prisma.TransactionClient;

export type TeamSummary = {
  id: string;
  name: string;
  deactivated: boolean;
  coachCount: number;
};

// Same order as the accounts list: the database's locale may not put accented
// names in French order, so the screens read the sorted rows.
function byFrenchName<T extends { name: string }>(teams: T[]) {
  return teams.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export async function listTeams(client: Client): Promise<TeamSummary[]> {
  const rows = await client.team.findMany({
    select: {
      id: true,
      name: true,
      deactivatedAt: true,
      // Only those who can book for it: a deactivated account or a user who is
      // now an admin is still linked, but the screen must not count them.
      _count: {
        select: {
          coaches: { where: { deactivatedAt: null, role: "COACH" } },
        },
      },
    },
  });
  return byFrenchName(
    rows.map(({ id, name, deactivatedAt, _count }) => ({
      id,
      name,
      deactivated: deactivatedAt !== null,
      coachCount: _count.coaches,
    })),
  );
}

export type TeamOption = { id: string; name: string };

// What the basket and the account form offer: the active teams only. A
// deactivated team is still shown where it is history, never as a choice.
export async function listActiveTeamsForCoach(
  client: Client,
  coachId: string,
): Promise<TeamOption[]> {
  const teams = await client.team.findMany({
    where: { deactivatedAt: null, coaches: { some: { id: coachId } } },
    select: { id: true, name: true },
  });
  return byFrenchName(teams);
}

export async function listActiveTeams(client: Client): Promise<TeamOption[]> {
  const teams = await client.team.findMany({
    where: { deactivatedAt: null },
    select: { id: true, name: true },
  });
  return byFrenchName(teams);
}

// The name as the database compares it: ignoring case and accents.
async function findByName(client: Client, name: string) {
  const [team] = await client.$queryRaw<
    { id: string; deactivatedAt: Date | null }[]
  >`
    SELECT "id", "deactivatedAt" FROM "Team"
    WHERE "team_name_key"("name") = "team_name_key"(${name})
    LIMIT 1`;
  return team ?? null;
}

// Two admins naming a team at the same moment must not both pass the read
// below: the lock is taken on the name as the database compares it, so the
// second waits and then sees the first one's team. $executeRaw, because the
// lock returns no column.
async function lockName(tx: Prisma.TransactionClient, name: string) {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(
      hashtext('etoile-gym:team-name'),
      hashtext("team_name_key"(${name})))`;
}

function hasCode(error: unknown, code: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

// A unique violation still means the name is taken: the index decided a race
// the lock could not prevent (another path wrote the name, say).
async function nameTakenByRace(client: Client, name: string) {
  const raced = await findByName(client, name);
  return raced
    ? {
        status: "name-taken" as const,
        deactivated: raced.deactivatedAt !== null,
        teamId: raced.id,
      }
    : null;
}

export type CreateTeamResult =
  | { status: "created"; teamId: string }
  | { status: "name-taken"; deactivated: boolean; teamId: string };

export async function createTeam(
  client: PrismaClient,
  { name }: { name: string },
): Promise<CreateTeamResult> {
  try {
    return await client.$transaction(async (tx) => {
      await lockName(tx, name);
      const existing = await findByName(tx, name);
      if (existing) {
        return {
          status: "name-taken" as const,
          deactivated: existing.deactivatedAt !== null,
          teamId: existing.id,
        };
      }
      const team = await tx.team.create({
        data: { name },
        select: { id: true },
      });
      return { status: "created" as const, teamId: team.id };
    });
  } catch (error) {
    if (!hasCode(error, "P2002")) {
      throw error;
    }
    const taken = await nameTakenByRace(client, name);
    if (!taken) {
      throw error;
    }
    return taken;
  }
}

export type RenameTeamResult =
  | { status: "renamed" }
  | { status: "not-found" }
  | { status: "name-taken"; deactivated: boolean; teamId: string };

export async function renameTeam(
  client: PrismaClient,
  { teamId, name }: { teamId: string; name: string },
): Promise<RenameTeamResult> {
  try {
    return await client.$transaction(async (tx) => {
      const team = await tx.team.findUnique({
        where: { id: teamId },
        select: { id: true },
      });
      if (!team) {
        return { status: "not-found" as const };
      }
      await lockName(tx, name);
      const existing = await findByName(tx, name);
      if (existing && existing.id !== teamId) {
        return {
          status: "name-taken" as const,
          deactivated: existing.deactivatedAt !== null,
          teamId: existing.id,
        };
      }
      const changed = await tx.team.updateMany({
        where: { id: teamId },
        data: { name },
      });
      return changed.count === 1
        ? { status: "renamed" as const }
        : { status: "not-found" as const };
    });
  } catch (error) {
    if (!hasCode(error, "P2002")) {
      throw error;
    }
    const taken = await nameTakenByRace(client, name);
    if (!taken || taken.teamId === teamId) {
      throw error;
    }
    return taken;
  }
}

export type TeamStateResult =
  | { status: "deactivated" | "reactivated" }
  | { status: "not-found" | "already-deactivated" | "not-deactivated" };

// The conditional update names the expected state, so two admins acting at the
// same moment get one change and one refusal, the way the catalogue does.
export async function setTeamDeactivated(
  client: Client,
  { teamId, deactivated }: { teamId: string; deactivated: boolean },
): Promise<TeamStateResult> {
  const changed = await client.team.updateMany({
    where: deactivated
      ? { id: teamId, deactivatedAt: null }
      : { id: teamId, deactivatedAt: { not: null } },
    data: { deactivatedAt: deactivated ? new Date() : null },
  });
  if (changed.count === 1) {
    return { status: deactivated ? "deactivated" : "reactivated" };
  }
  const team = await client.team.findUnique({
    where: { id: teamId },
    select: { deactivatedAt: true },
  });
  if (!team) {
    return { status: "not-found" };
  }
  return {
    status: deactivated ? "already-deactivated" : "not-deactivated",
  };
}
