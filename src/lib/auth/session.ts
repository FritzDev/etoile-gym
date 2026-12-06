// The one place that checks the session, that the account is active, and the
// role. Every protected page and Server Action uses it. Server only.
//
// Never cache what it returns across requests (no "use cache", no cookie
// cache): a deactivated or demoted account must lose access on its next
// request, and one user's page must never be served to another.
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth/auth";
import { describeError } from "@/lib/core/log";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export async function readCurrentUser(
  requestHeaders: Headers,
): Promise<CurrentUser | null> {
  let result: Awaited<ReturnType<typeof auth.api.getSession>>;
  try {
    result = await auth.api.getSession({ headers: requestHeaders });
  } catch (error) {
    // Next.js logs errors with their causes, which can hold the session token:
    // only the kind of error goes further.
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    throw new Error(`Session lookup failed: ${describeError(cause)}`);
  }
  if (!result || result.user.deactivatedAt) {
    return null;
  }
  const { id, name, email, role } = result.user;
  // Anything but a known role gets no access.
  if (role !== "ADMIN" && role !== "COACH") {
    return null;
  }
  return { id, name, email, role };
}

// cache() only avoids a second lookup while one request is rendered. Nothing is
// kept between requests.
export const getCurrentUser = cache(async () =>
  readCurrentUser(await headers()),
);

// "COACH" means any active account: admins can do what coaches do.
export type Access =
  | { allowed: true; user: CurrentUser }
  | { allowed: false; reason: "signed-out" | "forbidden" };

// For Server Actions: they return a refusal rather than redirect.
export async function checkAccess(required: Role): Promise<Access> {
  const user = await getCurrentUser();
  if (!user) {
    return { allowed: false, reason: "signed-out" };
  }
  if (required === "ADMIN" && user.role !== "ADMIN") {
    return { allowed: false, reason: "forbidden" };
  }
  return { allowed: true, user };
}

// For pages: a visitor goes to sign-in, and a coach gets "page not found" on an
// admin page.
export async function requireAccess(required: Role): Promise<CurrentUser> {
  const access = await checkAccess(required);
  if (access.allowed) {
    return access.user;
  }
  if (access.reason === "signed-out") {
    redirect("/sign-in");
  }
  notFound();
}
