// The rules for managing accounts (docs/DECISIONS.md, 027). Server only. The
// Server Actions check the session and validate the input before calling these.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { issueActivationLink, lockUser } from "@/lib/auth/activation-link";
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
  // The teams a coach books for, deactivated ones included: the edit form keeps
  // them, while the person's summary only shows the active ones. An admin has
  // none.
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
// cannot demote or deactivate each other at the same moment.
function changeAccounts<T>(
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
      teams: { select: { id: true, deactivatedAt: true } },
    },
  });
}

// The teams must exist and be active. Coaches may have none; an admin has no
// team at all. Duplicates are refused by the shared Zod schema before this.
async function teamsAreUsable(
  tx: Prisma.TransactionClient,
  teamIds: string[],
  role: Role,
) {
  if (role !== "COACH") {
    return teamIds.length === 0;
  }
  if (teamIds.length === 0) {
    return true;
  }
  const found = await tx.team.count({
    where: { id: { in: teamIds }, deactivatedAt: null },
  });
  return found === teamIds.length;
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
  // The coach's teams. Callers that do not manage teams leave it out.
  teamIds?: string[];
};

// Creates the account with its first activation link. The returned URL is the
// only copy of the token: never log it.
export function addAccount(
  client: PrismaClient,
  {
    actorId,
    name,
    email,
    role,
    teamIds = [],
    appUrl,
  }: Details & { actorId: string; appUrl: string },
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
    if (!(await teamsAreUsable(tx, teamIds, role))) {
      return { status: "invalid-teams" as const };
    }
    const teams =
      role === "COACH" && teamIds.length > 0
        ? { connect: teamIds.map((id) => ({ id })) }
        : undefined;
    const { id } = await tx.user.create({
      data: { name, email, role, teams },
    });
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
    teamIds,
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
    if (teamIds !== undefined && !(await teamsAreUsable(tx, teamIds, role))) {
      return { status: "invalid-teams" as const };
    }

    // An admin has no team. A coach's active teams are replaced by the form's
    // choice, but the form only shows active teams: a deactivated one the coach
    // already has stays attached, or any unrelated edit would detach the coach
    // and reactivating the team later would not bring them back. A caller that
    // does not manage teams leaves them as they are.
    const nextTeamIds =
      role === "ADMIN"
        ? []
        : teamIds === undefined
          ? undefined
          : [
              ...new Set([
                ...teamIds,
                ...account.teams
                  .filter((team) => team.deactivatedAt !== null)
                  .map((team) => team.id),
              ]),
            ];
    await tx.user.update({
      where: { id: userId },
      data: {
        name,
        email,
        role,
        // The version the next edit form gets must move when only the teams
        // changed, so a second stale form is refused too.
        updatedAt: new Date(),
        ...(nextTeamIds === undefined
          ? {}
          : { teams: { set: nextTeamIds.map((id) => ({ id })) } }),
      },
    });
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
