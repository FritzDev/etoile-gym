"use server";

// Managing accounts. Each action is a public endpoint: it checks for an admin
// before it looks at its input (docs/DECISIONS.md, 024 and 027).
import { refresh } from "next/cache";
import {
  accountSchema,
  accountTargetSchema,
  accountUpdateSchema,
} from "@/lib/account-schemas";
import * as accounts from "@/lib/accounts";
import { db } from "@/lib/db";
import { parseAppUrlEnv } from "@/lib/env";
import { logError } from "@/lib/log";
import { checkAccess } from "@/lib/session";

// What every action may answer instead of doing its work.
export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

type FieldErrors = { name?: string; email?: string; role?: string };

// A link is only ever in this answer: it cannot be read again. Never log it.
export type NewLink = {
  url: string;
  expiresAt: Date;
  kind: "activation" | "reset";
};

export type CreateAccountResult =
  | Refusal
  | { status: "invalid-fields"; errors: FieldErrors }
  | { status: "email-taken"; deactivated: boolean }
  | { status: "created"; userId: string; link: NewLink };

export type UpdateAccountResult =
  | Refusal
  | { status: "invalid-fields"; errors: FieldErrors }
  | { status: "email-taken"; deactivated: boolean }
  | { status: "not-found" | "stale" | "last-admin" }
  // signedOut: the admin changed their own email or role.
  | { status: "updated"; accessEnded: boolean; signedOut: boolean };

export type CreateLinkResult =
  | Refusal
  | { status: "not-found" | "deactivated" }
  | { status: "issued"; link: NewLink };

export type DeactivateResult =
  | Refusal
  | { status: "not-found" | "already-deactivated" | "last-admin" }
  // signedOut: the admin deactivated their own account.
  | { status: "deactivated"; signedOut: boolean };

export type ReactivateResult =
  | Refusal
  | { status: "not-found" | "not-deactivated" | "reactivated" };

export async function createAccount(
  input: unknown,
): Promise<CreateAccountResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid-fields", errors: fieldErrors(parsed.error) };
  }

  return attempt("Account creation failed", async () => {
    const result = await accounts.addAccount(db, {
      ...parsed.data,
      actorId: access.user.id,
      appUrl: appUrl(),
    });
    if (result.status !== "created") {
      return result;
    }
    const { userId, url, expiresAt } = result;
    refresh();
    return {
      status: "created",
      userId,
      link: { url, expiresAt, kind: "activation" },
    };
  });
}

export async function updateAccount(
  input: unknown,
): Promise<UpdateAccountResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = accountUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    // A bad id or version is not something the form can show.
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Account update failed", async () => {
    const result = await accounts.editAccount(db, {
      ...parsed.data,
      actorId: access.user.id,
    });
    if (result.status !== "updated") {
      refreshAfterRefusal(result.status);
      return result;
    }
    const signedOut =
      result.accessEnded && parsed.data.userId === access.user.id;
    // The page of someone signed out would redirect under the answer.
    if (!signedOut) {
      refresh();
    }
    return { ...result, signedOut };
  });
}

export async function createLink(input: unknown): Promise<CreateLinkResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = accountTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Link creation failed", async () => {
    const result = await accounts.createAccountLink(db, {
      userId: parsed.data.userId,
      actorId: access.user.id,
      appUrl: appUrl(),
    });
    if (result.status !== "issued") {
      refreshAfterRefusal(result.status);
      return result;
    }
    const { url, expiresAt, kind } = result;
    refresh();
    return { status: "issued", link: { url, expiresAt, kind } };
  });
}

export async function deactivateAccount(
  input: unknown,
): Promise<DeactivateResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = accountTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Account deactivation failed", async () => {
    const result = await accounts.deactivateAccount(db, {
      userId: parsed.data.userId,
      actorId: access.user.id,
    });
    if (result.status !== "deactivated") {
      refreshAfterRefusal(result.status);
      return result;
    }
    const signedOut = parsed.data.userId === access.user.id;
    if (!signedOut) {
      refresh();
    }
    return { status: "deactivated", signedOut };
  });
}

export async function reactivateAccount(
  input: unknown,
): Promise<ReactivateResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = accountTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Account reactivation failed", async () => {
    const result = await accounts.reactivateAccount(db, {
      userId: parsed.data.userId,
      actorId: access.user.id,
    });
    if (result.status === "reactivated") {
      refresh();
    } else {
      refreshAfterRefusal(result.status);
    }
    return result;
  });
}

// Not exported: every export of this file is an action anyone can call.

function appUrl() {
  return parseAppUrlEnv(process.env).BETTER_AUTH_URL;
}

// The screen was out of date: send it the account as it is now. Not after
// "forbidden", where the page itself would now refuse the admin.
function refreshAfterRefusal(status: string) {
  if (status !== "forbidden") {
    refresh();
  }
}

async function attempt<T>(
  context: string,
  work: () => Promise<T>,
): Promise<T | { status: "failed" }> {
  try {
    return await work();
  } catch (error) {
    logError(context, error);
    return { status: "failed" };
  }
}

function fieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: FieldErrors = {};
  for (const { path, message } of error.issues) {
    const [field] = path;
    if (field === "name" || field === "email" || field === "role") {
      errors[field] ??= message;
    }
  }
  return errors;
}
