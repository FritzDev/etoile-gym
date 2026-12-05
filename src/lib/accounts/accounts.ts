// The rules for managing accounts (docs/DECISIONS.md, 027). Server only. The
// Server Actions check the session and validate the input before calling these.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { issueActivationLink, lockUser } from "@/lib/auth/activation-link";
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

// The password of an account that has been activated.
const withPassword = {
  providerId: "credential",
  password: { not: null },
} satisfies Prisma.AccountWhereInput;

// Who can manage accounts today: an invited admin cannot sign in yet.
const activeAdmin = {
  role: "ADMIN",
  deactivatedAt: null,
  accounts: { some: withPassword },
} satisfies Prisma.UserWhereInput;

// --- Reading -----------------------------------------------------------------

export type AccountState = "waiting" | "active" | "deactivated";

export type AccountSummary = {
  id: string;
  name: string;
  email: string;
  role: Role;
  state: AccountState;
  // The teams an account books for, deactivated ones included. They are linked
  // from the team's own screen (docs/DECISIONS.md, 047 and 049); the person's
  // summary only shows the active ones. An admin may have teams too.
  teams: PersonTeam[];
  // The unused link, if any. A deactivated account has none that works.
  link: { expiresAt: Date; expired: boolean } | null;
  // Sent back by the edit form: see accountUpdateSchema.
  version: string;
};

// No password or token hash is read: only whether there is one.
const summaryFields = {
  id: true,
  name: true,
  email: true,
  role: true,
  deactivatedAt: true,
  updatedAt: true,
  accounts: { where: withPassword, select: { id: true } },
  teams: {
    select: { id: true, name: true, deactivatedAt: true },
  },
  activationTokens: {
    where: { usedAt: null },
    select: { expiresAt: true },
    orderBy: { createdAt: "desc" },
    take: 1,
  },
} satisfies Prisma.UserSelect;

function toSummary(
  user: Prisma.UserGetPayload<{ select: typeof summaryFields }>,
  now: Date,
): AccountSummary {
  const { id, name, email, role, deactivatedAt, updatedAt } = user;
  const state = deactivatedAt
    ? "deactivated"
    : user.accounts.length === 0
      ? "waiting"
      : "active";
  const [token] = user.activationTokens;
  const link =
    token && !deactivatedAt
      ? { expiresAt: token.expiresAt, expired: token.expiresAt <= now }
      : null;
  return {
    id,
    name,
    email,
    role,
    state,
    // Sorted here: the database may not put accented names in French order.
    teams: byTeamName(
      user.teams.map(({ id, name, deactivatedAt }) => ({
        id,
        name,
        deactivated: deactivatedAt !== null,
      })),
    ),
    link,
    version: updatedAt.toISOString(),
  };
}

export async function listAccounts(client: PrismaClient, now = new Date()) {
  const users = await client.user.findMany({ select: summaryFields });
  // Sorted here: the database may not put accented names in French order.
  return users
    .map((user) => toSummary(user, now))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "fr") || a.email.localeCompare(b.email),
    );
}

// --- Reading a page -----------------------------------------------------------

export type AccountStateFilter = "all" | "active" | "deactivated";

export type AccountFilters = {
  search: string;
  // null is every role.
  role: Role | null;
  state: AccountStateFilter;
};

export type AccountFiltersInput = {
  [key: string]: string | string[] | undefined;
};

export function parseAccountFilters(
  input: AccountFiltersInput,
): AccountFilters {
  const role = firstListValue(input.role);
  const state = firstListValue(input.state);
  return {
    search: parseListSearch(input.q),
    role: role === "ADMIN" || role === "COACH" ? role : null,
    // Active accounts only unless the address asks otherwise
    // (docs/DECISIONS.md, 050): an admin list never loads the deactivated ones
    // by default.
    state:
      state === "all" || state === "deactivated" ? state : ("active" as const),
  };
}

export function hasActiveAccountFilters(filters: AccountFilters) {
  return (
    filters.search !== "" || filters.role !== null || filters.state !== "active"
  );
}

type AccountIdRow = { id: string; sortKey: string };

// The page's ids, ordered by the unaccented lowercase name so the order and
// the cursor agree on every database (docs/DECISIONS.md, 044). The summaries
// are then read in one query, by id.
async function readAccountIdRows(
  client: PrismaClient,
  filters: AccountFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions: Prisma.Sql[] = [];
  if (filters.search !== "") {
    conditions.push(Prisma.sql`(
      strpos(
        public."catalogue_name_key"(u."name"),
        public."catalogue_name_key"(${filters.search})
      ) > 0
      OR strpos(lower(u."email"), lower(${filters.search})) > 0
    )`);
  }
  if (filters.role !== null) {
    conditions.push(Prisma.sql`u."role"::text = ${filters.role}`);
  }
  if (filters.state === "active") {
    conditions.push(Prisma.sql`u."deactivatedAt" IS NULL`);
  } else if (filters.state === "deactivated") {
    conditions.push(Prisma.sql`u."deactivatedAt" IS NOT NULL`);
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
  const where =
    conditions.length === 0
      ? Prisma.empty
      : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
  return client.$queryRaw<AccountIdRow[]>(Prisma.sql`
    SELECT u."id", public."catalogue_name_key"(u."name") AS "sortKey"
    FROM "User" u
    ${where}
    ORDER BY public."catalogue_name_key"(u."name"), u."id"
    LIMIT ${take}
  `);
}

// The accounts list, one page at a time, with the pages the address claims.
export async function readAccountsPages(
  client: PrismaClient,
  filters: AccountFilters,
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
  now = new Date(),
): Promise<PageBatch<AccountSummary>> {
  const take = pageSize * pageCount;
  const ids = await readAccountIdRows(client, filters, cursor, readLimit(take));
  const rows = await client.user.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: summaryFields,
  });
  const byId = new Map(rows.map((user) => [user.id, user]));
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [row.sortKey]);
  return {
    items: page.items.flatMap(({ id }) => {
      const user = byId.get(id);
      return user ? [toSummary(user, now)] : [];
    }),
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

export async function findAccount(
  client: PrismaClient,
  userId: string,
  now = new Date(),
) {
  const user = await client.user.findUnique({
    where: { id: userId },
    select: summaryFields,
  });
  return user ? toSummary(user, now) : null;
}

// --- Changing ----------------------------------------------------------------

type Forbidden = { status: "forbidden" };

// Every change to an account goes through here, one at a time: two admins
// cannot demote or deactivate each other at the same moment. Linking an account
// to a team changes the account too, so the team side takes the same lock.
export function changeAccounts<T>(
  client: PrismaClient,
  actorId: string,
  change: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T | Forbidden> {
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('etoile-gym:accounts'))`;
    // Checked again now that no other change can happen: the admin may have
    // lost access since their request was accepted.
    const actor = await tx.user.findFirst({
      where: { id: actorId, ...activeAdmin },
      select: { id: true },
    });
    if (!actor) {
      return { status: "forbidden" } as const;
    }
    return change(tx);
  });
}

// The account about to change. Activation and sign-in wait on the same lock.
async function lockAccount(tx: Prisma.TransactionClient, userId: string) {
  await lockUser(tx, userId);
  return tx.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      role: true,
      deactivatedAt: true,
      updatedAt: true,
      accounts: { where: withPassword, select: { id: true } },
    },
  });
}

async function isLastActiveAdmin(tx: Prisma.TransactionClient, userId: string) {
  const admins = await tx.user.findMany({
    where: activeAdmin,
    select: { id: true },
    take: 2,
  });
  return admins.length === 1 && admins[0]?.id === userId;
}

// Ends every way in that was given out before now, except the password.
async function endSessionsAndLinks(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await tx.activationToken.deleteMany({ where: { userId, usedAt: null } });
  await tx.session.deleteMany({ where: { userId } });
}

async function removePassword(tx: Prisma.TransactionClient, userId: string) {
  await tx.account.deleteMany({ where: { userId, providerId: "credential" } });
}

function isActiveAdmin(account: {
  role: Role;
  deactivatedAt: Date | null;
  accounts: unknown[];
}) {
  return (
    account.role === "ADMIN" &&
    !account.deactivatedAt &&
    account.accounts.length > 0
  );
}

// An admin sees the links they create, including links for other admins, and
// could keep one. Who made a link is not recorded, so when someone stops being
// an active admin, no pending link of any account can be trusted.
async function cancelAllLinks(tx: Prisma.TransactionClient) {
  await tx.activationToken.deleteMany({ where: { usedAt: null } });
}

type Details = {
  name: string;
  email: string;
  role: Role;
};

// Creates the account with its first activation link. The returned URL is the
// only copy of the token: never log it. A new account has no team yet: teams are
// linked from the team's own screen (docs/DECISIONS.md, 047).
export function addAccount(
  client: PrismaClient,
  {
    actorId,
    name,
    email,
    role,
    appUrl,
  }: Details & {
    actorId: string;
    appUrl: string;
  },
) {
  return changeAccounts(client, actorId, async (tx) => {
    // Emails are stored in lowercase, so this ignores case.
    const existing = await tx.user.findUnique({
      where: { email },
      select: { deactivatedAt: true },
    });
    if (existing) {
      return {
        status: "email-taken" as const,
        deactivated: existing.deactivatedAt !== null,
      };
    }
    const { id } = await tx.user.create({ data: { name, email, role } });
    const link = await issueActivationLink(tx, { userId: id, appUrl });
    return { status: "created" as const, userId: id, ...link };
  });
}

export function editAccount(
  client: PrismaClient,
  {
    actorId,
    userId,
    version,
    name,
    email,
    role,
  }: Details & { actorId: string; userId: string; version: string },
) {
  return changeAccounts(client, actorId, async (tx) => {
    const account = await lockAccount(tx, userId);
    if (!account) {
      return { status: "not-found" as const };
    }
    if (account.updatedAt.getTime() !== new Date(version).getTime()) {
      return { status: "stale" as const };
    }
    const emailChanged = email !== account.email;
    const roleChanged = role !== account.role;
    if (emailChanged) {
      const other = await tx.user.findUnique({
        where: { email },
        select: { deactivatedAt: true },
      });
      if (other) {
        return {
          status: "email-taken" as const,
          deactivated: other.deactivatedAt !== null,
        };
      }
    }
    if (role !== "ADMIN" && (await isLastActiveAdmin(tx, userId))) {
      return { status: "last-admin" as const };
    }

    const now = new Date();
    await tx.user.update({
      where: { id: userId },
      data: {
        name,
        email,
        role,
        // The version the next edit form gets must move with every change, so a
        // second stale form is refused too.
        updatedAt: now,
        // Teams are linked from the team side and stay with the account when
        // its role changes: an admin may book for a team like a coach
        // (docs/DECISIONS.md, 049).
      },
    });
    if (roleChanged) {
      // The team screen shows each linked account's role, so its version must
      // move too (lessons learned, L40).
      await tx.team.updateMany({
        where: { coaches: { some: { id: userId } } },
        data: { updatedAt: now },
      });
    }
    // A link made for a coach must not open an admin account, and an open
    // session must not gain rights or outlive the address it signed in with.
    const accessEnded = emailChanged || roleChanged;
    if (accessEnded) {
      await endSessionsAndLinks(tx, userId);
    }
    const allLinksCancelled = isActiveAdmin(account) && role !== "ADMIN";
    if (allLinksCancelled) {
      await cancelAllLinks(tx);
    }
    return { status: "updated" as const, accessEnded, allLinksCancelled };
  });
}

// A new link cancels the earlier ones. The password and the sessions stay until
// the link is used.
export function createAccountLink(
  client: PrismaClient,
  {
    actorId,
    userId,
    appUrl,
  }: { actorId: string; userId: string; appUrl: string },
) {
  return changeAccounts(client, actorId, async (tx) => {
    const account = await lockAccount(tx, userId);
    if (!account) {
      return { status: "not-found" as const };
    }
    if (account.deactivatedAt) {
      return { status: "deactivated" as const };
    }
    const link = await issueActivationLink(tx, { userId, appUrl });
    return {
      status: "issued" as const,
      kind: account.accounts.length === 0 ? "activation" : "reset",
      ...link,
    } as const;
  });
}

// Removes every way in: sessions, unused links and the password. The account
// and its history stay.
export function deactivateAccount(
  client: PrismaClient,
  { actorId, userId }: { actorId: string; userId: string },
) {
  return changeAccounts(client, actorId, async (tx) => {
    const account = await lockAccount(tx, userId);
    if (!account) {
      return { status: "not-found" as const };
    }
    if (account.deactivatedAt) {
      return { status: "already-deactivated" as const };
    }
    if (await isLastActiveAdmin(tx, userId)) {
      return { status: "last-admin" as const };
    }
    await tx.user.update({
      where: { id: userId },
      data: { deactivatedAt: new Date() },
    });
    await endSessionsAndLinks(tx, userId);
    await removePassword(tx, userId);
    const allLinksCancelled = isActiveAdmin(account);
    if (allLinksCancelled) {
      await cancelAllLinks(tx);
    }
    return { status: "deactivated" as const, allLinksCancelled };
  });
}

// The account then waits for activation: nothing from before works again.
export function reactivateAccount(
  client: PrismaClient,
  { actorId, userId }: { actorId: string; userId: string },
) {
  return changeAccounts(client, actorId, async (tx) => {
    const account = await lockAccount(tx, userId);
    if (!account) {
      return { status: "not-found" as const };
    }
    if (!account.deactivatedAt) {
      return { status: "not-deactivated" as const };
    }
    await endSessionsAndLinks(tx, userId);
    await removePassword(tx, userId);
    await tx.user.update({
      where: { id: userId },
      data: { deactivatedAt: null },
    });
    return { status: "reactivated" as const };
  });
}
