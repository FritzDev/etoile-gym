// Also loaded by scripts run with Node: relative imports, with their extension.
import { createHash, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";

export const ACTIVATION_LINK_DAYS = 7;
export const ACTIVATION_PATH = "/activate";

const TOKEN_BYTES = 32;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

// A fast hash is enough: the token is 256 random bits, so it cannot be guessed.
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// Makes concurrent changes to one account wait for each other.
export async function lockUser(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
}

// Creates a link and cancels the user's earlier unused ones. The returned URL
// is the only copy of the token: never log it.
export async function issueActivationLink(
  tx: Prisma.TransactionClient,
  {
    userId,
    appUrl,
    now = new Date(),
  }: { userId: string; appUrl: string; now?: Date },
) {
  await lockUser(tx, userId);
  await tx.activationToken.deleteMany({ where: { userId, usedAt: null } });

  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(now.getTime() + ACTIVATION_LINK_DAYS * DAY_IN_MS);
  await tx.activationToken.create({
    data: { userId, tokenHash: hashToken(token), expiresAt },
  });

  // After "#", the token is not sent to any server or written to request logs.
  return { url: `${appUrl}${ACTIVATION_PATH}#${token}`, expiresAt };
}

// Sets the password and ends the user's sessions. Returns false when the link
// is unknown, used, expired or belongs to a deactivated account.
export async function setPasswordFromLink(
  client: PrismaClient,
  { token, password }: { token: string; password: string },
  hashPassword: (password: string) => Promise<string>,
  now = new Date(),
) {
  const link = await client.activationToken.findFirst({
    where: {
      tokenHash: hashToken(token),
      usedAt: null,
      expiresAt: { gt: now },
      user: { deactivatedAt: null },
    },
    select: { id: true, userId: true },
  });
  if (!link) {
    return false;
  }

  // Slow on purpose, so it happens before the transaction opens.
  const passwordHash = await hashPassword(password);
  const { userId } = link;

  return client.$transaction(async (tx) => {
    await lockUser(tx, userId);

    // The account may have been deactivated since the first check.
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { deactivatedAt: true },
    });
    if (!user || user.deactivatedAt) {
      return false;
    }

    // The condition is part of the update, so one link is consumed once. Keep
    // it to columns of this table: Prisma then sends a single UPDATE.
    const consumed = await tx.activationToken.updateMany({
      where: { id: link.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (consumed.count !== 1) {
      return false;
    }

    await tx.account.upsert({
      where: {
        providerId_accountId: { providerId: "credential", accountId: userId },
      },
      create: {
        userId,
        providerId: "credential",
        accountId: userId,
        password: passwordHash,
      },
      update: { password: passwordHash },
    });
    await tx.session.deleteMany({ where: { userId } });
    return true;
  });
}
