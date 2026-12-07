// The teams (« Équipes ») an account books for. Admins keep the list and attach
// teams to accounts, coaches and admins alike; teams are deactivated, never
// deleted, because reservations point to them (docs/DECISIONS.md, 034 and 049).
// Server only. The Server Actions check the session and the role and validate
// the input before calling these.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { changeAccounts } from "@/lib/accounts/accounts";
import {
  defaultPageSize,
  firstListValue,
  type PageBatch,
  type PageCursor,
  parseListSearch,
  readLimit,
  takePageBatch,
} from "@/lib/core/pagination";
import { byTeamName, type PersonTeam } from "@/lib/core/people";

type Client = PrismaClient | Prisma.TransactionClient;

export type TeamAccountLink = {
  id: string;
  name: string;
};

export type TeamSummary = {
  id: string;
  name: string;
  deactivated: boolean;
  // The active accounts linked to the team, coaches and admins alike.
  accountCount: number;
  // Their names, as the list's card shows them. Sorted in French order here:
  // the database may not put accented names in that order.
  accounts: TeamAccountLink[];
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
      // Only those who can book for it: a deactivated account is still linked,
      // but the screen must not count or name it. An admin counts as a coach
      // does (docs/DECISIONS.md, 049).
      coaches: {
        where: { deactivatedAt: null },
        select: { id: true, name: true },
      },
    },
  });
  return byFrenchName(
    rows.map(({ id, name, deactivatedAt, coaches }) => ({
      id,
      name,
      deactivated: deactivatedAt !== null,
      accountCount: coaches.length,
      accounts: byFrenchName([...coaches]),
    })),
  );
}

// --- Reading a page -----------------------------------------------------------

export type TeamStateFilter = "all" | "active" | "deactivated";

export type TeamFilters = {
  search: string;
  state: TeamStateFilter;
};

export type TeamFiltersInput = {
  [key: string]: string | string[] | undefined;
};

export function parseTeamFilters(input: TeamFiltersInput): TeamFilters {
  const state = firstListValue(input.state);
  return {
    search: parseListSearch(input.q),
    // Active rows only unless the address asks otherwise (docs/DECISIONS.md,
    // 050): an admin list never loads the deactivated rows by default.
    state:
      state === "all" || state === "deactivated" ? state : ("active" as const),
  };
}

export function hasActiveTeamFilters(filters: TeamFilters) {
  return filters.search !== "" || filters.state !== "active";
}

type TeamIdRow = { id: string; sortKey: string };

async function readTeamIdRows(
  client: Client,
  filters: TeamFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions: Prisma.Sql[] = [];
  if (filters.search !== "") {
    conditions.push(Prisma.sql`strpos(
      public."team_name_key"(t."name"),
      public."team_name_key"(${filters.search})
    ) > 0`);
  }
  if (filters.state === "active") {
    conditions.push(Prisma.sql`t."deactivatedAt" IS NULL`);
  } else if (filters.state === "deactivated") {
    conditions.push(Prisma.sql`t."deactivatedAt" IS NOT NULL`);
  }
  if (cursor !== null) {
    const key = String(cursor.key[0] ?? "");
    conditions.push(Prisma.sql`(
      public."team_name_key"(t."name") > ${key}
      OR (
        public."team_name_key"(t."name") = ${key}
        AND t."id" > ${cursor.id}
      )
    )`);
  }
  const where =
    conditions.length === 0
      ? Prisma.empty
      : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
  return client.$queryRaw<TeamIdRow[]>(Prisma.sql`
    SELECT t."id", public."team_name_key"(t."name") AS "sortKey"
    FROM "Team" t
    ${where}
    ORDER BY public."team_name_key"(t."name"), t."id"
    LIMIT ${take}
  `);
}

// The teams list, one page at a time, with the pages the address claims.
export async function readTeamsPages(
  client: Client,
  filters: TeamFilters,
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageBatch<TeamSummary>> {
  const take = pageSize * pageCount;
  const ids = await readTeamIdRows(client, filters, cursor, readLimit(take));
  const rows = await client.team.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: {
      id: true,
      name: true,
      deactivatedAt: true,
      coaches: {
        where: { deactivatedAt: null },
        select: { id: true, name: true },
      },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [row.sortKey]);
  return {
    items: page.items.flatMap(({ id }) => {
      const row = byId.get(id);
      return row
        ? [
            {
              id: row.id,
              name: row.name,
              deactivated: row.deactivatedAt !== null,
              accountCount: row.coaches.length,
              accounts: byFrenchName([...row.coaches]),
            },
          ]
        : [];
    }),
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

// The teams a reservation filter offers, active or not: a reservation keeps
// the name it booked for, so its team stays selectable (docs/DECISIONS.md,
// 034).
export async function listTeamOptions(
  client: Client,
): Promise<{ id: string; name: string }[]> {
  const teams = await client.team.findMany({
    select: { id: true, name: true },
  });
  return byFrenchName(teams);
}

// The two account numbers the header shows: every linked account, as the
// accounts section lists them, and how many of those links are deactivated
// (docs/DECISIONS.md, 047). The database counts both, so the header leaves the
// member rows to the paged list (048); one helper defines the rule for the two
// readers below.
async function readTeamAccountCounts(client: Client, teamId: string) {
  const [team, deactivatedAccountCount] = await Promise.all([
    client.team.findUnique({
      where: { id: teamId },
      select: { _count: { select: { coaches: true } } },
    }),
    client.user.count({
      where: {
        teams: { some: { id: teamId } },
        deactivatedAt: { not: null },
      },
    }),
  ]);
  return {
    accountCount: team?._count.coaches ?? 0,
    deactivatedAccountCount,
  };
}

// The team's header, without its accounts: the member list is read one page at a
// time.
export async function findTeamSummary(
  client: Client,
  teamId: string,
): Promise<Omit<TeamDetail, "accounts"> | null> {
  const [team, accounts] = await Promise.all([
    client.team.findUnique({
      where: { id: teamId },
      select: {
        id: true,
        name: true,
        deactivatedAt: true,
        updatedAt: true,
        // Every reservation the team ever made, counted by the database.
        _count: { select: { reservations: true } },
      },
    }),
    readTeamAccountCounts(client, teamId),
  ]);
  if (!team) {
    return null;
  }
  return {
    id: team.id,
    name: team.name,
    deactivated: team.deactivatedAt !== null,
    version: team.updatedAt.toISOString(),
    ...accounts,
    reservationCount: team._count.reservations,
  };
}

type AccountIdRow = { id: string; sortKey: string };

async function readTeamAccountIdRows(
  client: Client,
  teamId: string,
  search: string,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions: Prisma.Sql[] = [Prisma.sql`ct."A" = ${teamId}`];
  if (search !== "") {
    conditions.push(Prisma.sql`(
      strpos(
        public."catalogue_name_key"(u."name"),
        public."catalogue_name_key"(${search})
      ) > 0
      OR strpos(lower(u."email"), lower(${search})) > 0
    )`);
  }
  if (cursor !== null) {
    const key = String(cursor.key[0] ?? "");
    conditions.push(Prisma.sql`(
      public."catalogue_name_key"(u."name") > ${key}
      OR (
        public."catalogue_name_key"(u."name") = ${key}
        AND u."id" > ${cursor.id}
      )
    )`);
  }
  return client.$queryRaw<AccountIdRow[]>(Prisma.sql`
    SELECT u."id", public."catalogue_name_key"(u."name") AS "sortKey"
    FROM "User" u
    JOIN "_CoachTeams" ct ON ct."B" = u."id"
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY public."catalogue_name_key"(u."name"), u."id"
    LIMIT ${take}
  `);
}

// The accounts linked to a team, one page at a time. A deactivated account
// stays linked until an admin removes it (docs/DECISIONS.md, 047).
export async function readTeamAccountsPages(
  client: Client,
  {
    teamId,
    search,
  }: {
    teamId: string;
    search: string;
  },
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageBatch<TeamAccount>> {
  const take = pageSize * pageCount;
  const ids = await readTeamAccountIdRows(
    client,
    teamId,
    search,
    cursor,
    readLimit(take),
  );
  const rows = await client.user.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: accountFields,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [row.sortKey]);
  return {
    items: page.items.flatMap(({ id }) => {
      const row = byId.get(id);
      return row ? [toTeamAccount(row)] : [];
    }),
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

export type TeamAccount = {
  id: string;
  name: string;
  email: string;
  role: Role;
  // A deactivated account stays linked until an admin removes it; the row says
  // so, because the teams list does not count it (docs/DECISIONS.md, 047).
  deactivated: boolean;
  teams: PersonTeam[];
};

export type TeamDetail = {
  id: string;
  name: string;
  deactivated: boolean;
  // The team's own last change, sent back by the screen: a stale link or
  // unlink is refused (docs/DECISIONS.md, 027 and 047).
  version: string;
  // Every linked account, as the accounts section lists them, deactivated ones
  // included, and every reservation the team ever made: what the header shows.
  accountCount: number;
  // How many of those links are deactivated. The header names them, since the
  // teams list only counts the ones that can still book (docs/DECISIONS.md, 047).
  deactivatedAccountCount: number;
  reservationCount: number;
  accounts: TeamAccount[];
};

const accountFields = {
  id: true,
  name: true,
  email: true,
  role: true,
  deactivatedAt: true,
  teams: { select: { id: true, name: true, deactivatedAt: true } },
} satisfies Prisma.UserSelect;

function toTeamAccount(account: {
  id: string;
  name: string;
  email: string;
  role: Role;
  deactivatedAt: Date | null;
  teams: { id: string; name: string; deactivatedAt: Date | null }[];
}): TeamAccount {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    deactivated: account.deactivatedAt !== null,
    // Sorted here: the database may not put accented names in French order.
    teams: byTeamName(
      account.teams.map(({ id, name, deactivatedAt }) => ({
        id,
        name,
        deactivated: deactivatedAt !== null,
      })),
    ),
  };
}

export async function findTeam(
  client: Client,
  teamId: string,
): Promise<TeamDetail | null> {
  const team = await client.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      name: true,
      deactivatedAt: true,
      updatedAt: true,
      coaches: { select: accountFields },
      _count: { select: { reservations: true } },
    },
  });
  if (!team) {
    return null;
  }
  const counts = await readTeamAccountCounts(client, teamId);
  return {
    id: team.id,
    name: team.name,
    deactivated: team.deactivatedAt !== null,
    version: team.updatedAt.toISOString(),
    ...counts,
    reservationCount: team._count.reservations,
    accounts: team.coaches
      .map(toTeamAccount)
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, "fr") ||
          a.email.localeCompare(b.email, "fr"),
      ),
  };
}

export type TeamAccountOption = {
  id: string;
  name: string;
  email: string;
};

// The active accounts a team may still receive: a deactivated account and one
// already linked are never offered. Coaches and admins alike can book for a
// team (docs/DECISIONS.md, 049). An account still waiting for activation is
// offered: a new account can be linked before opening its link (047).
export async function listLinkableAccounts(
  client: Client,
  teamId: string,
): Promise<TeamAccountOption[]> {
  const accounts = await client.user.findMany({
    where: {
      deactivatedAt: null,
      teams: { none: { id: teamId } },
    },
    select: { id: true, name: true, email: true },
  });
  return accounts.sort(
    (a, b) =>
      a.name.localeCompare(b.name, "fr") ||
      a.email.localeCompare(b.email, "fr"),
  );
}

// The team row locks while its accounts change, so two admins cannot link or
// unlink at the same moment, and its updatedAt moves with each change so an
// older screen is refused (docs/DECISIONS.md, 027 and 047).
async function lockTeam(tx: Prisma.TransactionClient, teamId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Team" WHERE "id" = ${teamId} FOR UPDATE`;
  return tx.team.findUnique({
    where: { id: teamId },
    select: { deactivatedAt: true, updatedAt: true },
  });
}

function isStale(version: string, updatedAt: Date) {
  return updatedAt.getTime() !== new Date(version).getTime();
}

export type LinkAccountResult =
  | { status: "linked"; version: string }
  | {
      status:
        | "forbidden"
        | "not-found"
        | "stale"
        | "team-inactive"
        | "account-unavailable"
        | "already-linked";
    };

export function linkAccount(
  client: PrismaClient,
  {
    actorId,
    teamId,
    userId,
    version,
  }: { actorId: string; teamId: string; userId: string; version: string },
): Promise<LinkAccountResult> {
  return changeAccounts(client, actorId, async (tx) => {
    const team = await lockTeam(tx, teamId);
    if (!team) {
      return { status: "not-found" as const };
    }
    if (isStale(version, team.updatedAt)) {
      return { status: "stale" as const };
    }
    if (team.deactivatedAt) {
      return { status: "team-inactive" as const };
    }
    const account = await tx.user.findUnique({
      where: { id: userId },
      select: {
        deactivatedAt: true,
        teams: { where: { id: teamId }, select: { id: true } },
      },
    });
    if (!account || account.deactivatedAt) {
      return { status: "account-unavailable" as const };
    }
    // A coach and an admin can both belong to a team (docs/DECISIONS.md, 049).
    if (account.teams.length > 0) {
      return { status: "already-linked" as const };
    }
    const changed = await tx.team.update({
      where: { id: teamId },
      data: {
        updatedAt: new Date(),
        coaches: { connect: { id: userId } },
      },
      select: { updatedAt: true },
    });
    return {
      status: "linked" as const,
      version: changed.updatedAt.toISOString(),
    };
  });
}

export type UnlinkAccountResult =
  | { status: "unlinked"; version: string }
  | { status: "forbidden" | "not-found" | "stale" | "not-linked" };

export function unlinkAccount(
  client: PrismaClient,
  {
    actorId,
    teamId,
    userId,
    version,
  }: { actorId: string; teamId: string; userId: string; version: string },
): Promise<UnlinkAccountResult> {
  return changeAccounts(client, actorId, async (tx) => {
    const team = await lockTeam(tx, teamId);
    if (!team) {
      return { status: "not-found" as const };
    }
    if (isStale(version, team.updatedAt)) {
      return { status: "stale" as const };
    }
    const linked = await tx.team.findUnique({
      where: { id: teamId },
      select: { coaches: { where: { id: userId }, select: { id: true } } },
    });
    if (!linked || linked.coaches.length === 0) {
      return { status: "not-linked" as const };
    }
    const changed = await tx.team.update({
      where: { id: teamId },
      data: {
        updatedAt: new Date(),
        coaches: { disconnect: { id: userId } },
      },
      select: { updatedAt: true },
    });
    return {
      status: "unlinked" as const,
      version: changed.updatedAt.toISOString(),
    };
  });
}

export type TeamOption = { id: string; name: string };

// What the basket offers: the active teams only. A deactivated team is still
// shown where it is history, never as a choice.
export async function listActiveTeamsForAccount(
  client: Client,
  accountId: string,
): Promise<TeamOption[]> {
  const teams = await client.team.findMany({
    where: { deactivatedAt: null, coaches: { some: { id: accountId } } },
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
// the lock could not prevent (another path wrote the name, say). If the row is
// gone too, the original error is the only honest answer.
async function nameTakenByRace(client: Client, name: string, error: unknown) {
  const raced = await findByName(client, name);
  if (!raced) {
    throw error;
  }
  return {
    status: "name-taken" as const,
    deactivated: raced.deactivatedAt !== null,
    teamId: raced.id,
  };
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
    return nameTakenByRace(client, name, error);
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
    return nameTakenByRace(client, name, error);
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
