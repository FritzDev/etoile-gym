// Real requests to the authentication endpoint, for integration tests.
import { randomUUID } from "node:crypto";
import type { Role } from "@/generated/prisma/enums";
import {
  issueActivationLink,
  setPasswordFromLink,
} from "@/lib/auth/activation-link";
import { hashPassword } from "@/lib/auth/auth";
import { handleAuthRequest } from "@/lib/auth/auth-route";
import { newPasswordSchemaFor } from "@/lib/auth/auth-schemas";
import { db } from "@/lib/core/db";

// The same as BETTER_AUTH_URL in these tests: see tests/integration/setup.ts.
export const appUrl = "http://localhost:3000";

export function authRequest(
  path: string,
  {
    method = "POST",
    body = {},
    cookie,
    ip = "198.18.0.1",
    origin = appUrl,
    headers = {},
    base = appUrl,
  }: {
    method?: string;
    body?: unknown;
    cookie?: string;
    ip?: string;
    origin?: string;
    headers?: Record<string, string>;
    base?: string;
  } = {},
) {
  return new Request(`${base}/api/auth/${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      origin,
      "x-forwarded-for": ip,
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}

export function signInRequest(
  email: string,
  password: string,
  options: Parameters<typeof authRequest>[1] = {},
) {
  return authRequest("sign-in/email", {
    ...options,
    body: { email, password },
  });
}

export function sendSignIn(
  email: string,
  password: string,
  options: Parameters<typeof authRequest>[1] = {},
) {
  return handleAuthRequest(signInRequest(email, password, options));
}

// The Cookie header a browser would send back.
export function cookieOf(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

export async function createAccount({ role = "COACH" }: { role?: Role } = {}) {
  const name = "Camille Exemple";
  const email = `${role.toLowerCase()}-${randomUUID()}@example.com`;
  // A random UUID can still hold a repeated or sequential run, so keep
  // drawing one until the activation rules accept it.
  const schema = newPasswordSchemaFor({ name, email });
  let password = "";
  do {
    password = `test-${randomUUID()}`;
  } while (!schema.safeParse(password).success);
  const { id } = await db.user.create({
    data: { name, email, role },
  });
  const { url } = await db.$transaction((tx) =>
    issueActivationLink(tx, { userId: id, appUrl }),
  );
  await setPasswordFromLink(
    db,
    { token: new URL(url).hash.slice(1), password },
    hashPassword,
  );
  return { id, email, password };
}

export function deactivate(id: string) {
  return db.user.update({
    where: { id },
    data: { deactivatedAt: new Date() },
  });
}
