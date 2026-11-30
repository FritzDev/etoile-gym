// Also loaded by scripts run with Node: relative imports, with their extension.
import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { issueActivationLink } from "../auth/activation-link.ts";

export type Refusal = "admin-exists" | "not-an-admin" | "deactivated";

type Plan =
  | { action: "create" }
  | { action: "renew"; userId: string }
  | { action: "refuse"; reason: Refusal };

// This command only creates the first admin. For an existing active admin, it
// can issue a new link: a lost link, or a forgotten password with no other
// admin to ask. Every other account is managed in the app.
export async function planFirstAdmin(
  client: Prisma.TransactionClient,
  email: string,
): Promise<Plan> {
  const user = await client.user.findUnique({
    where: { email },
    select: { id: true, role: true, deactivatedAt: true },
  });
  if (user) {
    if (user.deactivatedAt) {
      return { action: "refuse", reason: "deactivated" };
    }
    return user.role === "ADMIN"
      ? { action: "renew", userId: user.id }
      : { action: "refuse", reason: "not-an-admin" };
  }

  const activeAdmins = await client.user.count({
    where: { role: "ADMIN", deactivatedAt: null },
  });
  return activeAdmins === 0
    ? { action: "create" }
    : { action: "refuse", reason: "admin-exists" };
}

export async function createFirstAdminLink(
  client: PrismaClient,
  { email, name, appUrl }: { email: string; name: string; appUrl: string },
) {
  return client.$transaction(async (tx) => {
    // Decided again inside the transaction that writes.
    const plan = await planFirstAdmin(tx, email);
    if (plan.action === "refuse") {
      return { status: "refused" as const, reason: plan.reason };
    }
    const userId =
      plan.action === "renew"
        ? plan.userId
        : (await tx.user.create({ data: { email, name, role: "ADMIN" } })).id;
    const link = await issueActivationLink(tx, { userId, appUrl });
    return { status: "issued" as const, ...link };
  });
}
