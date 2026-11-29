import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";

const bodySchema = z.object({ email: z.string(), password: z.string() });

// Whether what was typed still opens the account, as it is now. Anything that
// cannot be checked is refused.
export async function signInStillAllowed(
  client: PrismaClient,
  {
    userId,
    body,
    verifyPassword,
  }: {
    userId: string;
    body: unknown;
    verifyPassword: (input: {
      hash: string;
      password: string;
    }) => Promise<boolean>;
  },
) {
  const typed = bodySchema.safeParse(body);
  if (!typed.success) {
    return false;
  }

  const user = await client.$transaction(async (tx) => {
    // Every change that revokes access locks this row first, so this waits for
    // one that is still being saved. Sign-ins do not make each other wait.
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR SHARE`;
    return tx.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        deactivatedAt: true,
        accounts: {
          where: { providerId: "credential", accountId: userId },
          select: { password: true },
        },
      },
    });
  });

  const hash = user?.accounts[0]?.password;
  if (
    !user ||
    user.deactivatedAt ||
    !hash ||
    user.email !== typed.data.email.toLowerCase()
  ) {
    return false;
  }
  // Slow on purpose, so it runs after the lock is released. A change saved from
  // now on sees the session and ends it.
  return verifyPassword({ hash, password: typed.data.password });
}
