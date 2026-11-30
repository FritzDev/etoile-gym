"use server";

import { setPasswordFromLink } from "@/lib/auth/activation-link";
import { hashPassword } from "@/lib/auth/auth";
import { activationSchema } from "@/lib/auth/auth-schemas";
import { db } from "@/lib/core/db";
import { logError } from "@/lib/core/log";

export type ActivationResult =
  | { status: "done" }
  | { status: "invalid-link" }
  | { status: "invalid-password"; message: string }
  | { status: "failed" };

// The only Server Action that works without a session: here, the single-use
// token of the activation link is the permission (docs/DECISIONS.md, 023).
export async function activateAccount(
  input: unknown,
): Promise<ActivationResult> {
  const parsed = activationSchema.safeParse(input);
  if (!parsed.success) {
    const { issues } = parsed.error;
    const [first] = issues;
    return first && issues.every((issue) => issue.path[0] === "password")
      ? { status: "invalid-password", message: first.message }
      : { status: "invalid-link" };
  }

  try {
    const done = await setPasswordFromLink(db, parsed.data, hashPassword);
    return { status: done ? "done" : "invalid-link" };
  } catch (error) {
    logError("Activation failed", error);
    return { status: "failed" };
  }
}
