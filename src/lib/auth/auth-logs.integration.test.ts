import { format } from "node:util";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { activateAccount } from "@/app/(auth)/activate/actions";
import { hashToken, issueActivationLink } from "@/lib/auth/activation-link";
import { handleAuthRequest } from "@/lib/auth/auth-route";
import { readCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import {
  appUrl,
  authRequest,
  cookieOf,
  createAccount,
  deactivate,
  sendSignIn,
} from "../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));
afterEach(() => vi.restoreAllMocks());

// Everything written to the console or straight to the output streams.
function captureOutput() {
  const lines: string[] = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      // As the console formats it: an error comes with its cause and fields.
      lines.push(format(...args));
    });
  }
  return () => lines.join("\n");
}

test("the capture sees everything the console would print", () => {
  const output = captureOutput();

  console.error(
    "failed",
    new Error("outer", { cause: new Error("inside-the-cause") }),
  );
  console.warn("details", { nested: { token: "inside-an-object" } });

  expect(output()).toContain("inside-the-cause");
  expect(output()).toContain("inside-an-object");
});

test("no password, token, hash, email or connection string is logged", async () => {
  const output = captureOutput();
  const user = await createAccount();
  const wrong = "wrong-password-do-not-log";

  const signedIn = await sendSignIn(user.email, user.password);
  const cookie = cookieOf(signedIn);
  await sendSignIn(user.email, wrong);
  await sendSignIn("nobody@example.com", wrong);
  await sendSignIn(user.email, wrong, {
    origin: "https://attacker.example.com",
    headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors" },
  });
  await handleAuthRequest(
    authRequest("sign-out", { cookie, origin: "https://other.example.com" }),
  );
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await sendSignIn(user.email, wrong, { ip: "198.18.9.9" });
  }
  await handleAuthRequest(authRequest("sign-out", { cookie }));
  const { url } = await db.$transaction((tx) =>
    issueActivationLink(tx, { userId: user.id, appUrl }),
  );
  const token = new URL(url).hash.slice(1);
  await activateAccount({ token, password: "short" });
  await activateAccount({ token, password: "the-new-password-do-not-log" });
  await activateAccount({ token, password: "the-new-password-do-not-log" });
  await deactivate(user.id);
  await sendSignIn(user.email, "the-new-password-do-not-log");
  // Database failures whose errors quote everything they were given. Each one
  // happens at a different depth, with its own way of being logged.
  const leaky = () =>
    new Error(
      `${user.password} ${token} ${cookie} ${process.env.DATABASE_URL}`,
    );
  const failures: string[] = [];
  const failOnce = (model: "rateLimit" | "user" | "session") => {
    const method = model === "rateLimit" ? "findMany" : "findFirst";
    return vi
      .spyOn(db[model] as typeof db.user, method as "findFirst")
      .mockRejectedValueOnce(leaky());
  };
  // 1. Before the endpoint runs.
  failOnce("rateLimit");
  failures.push(`${(await sendSignIn(user.email, wrong)).status}`);
  // 2. Inside the sign-in endpoint.
  failOnce("user");
  failures.push(
    `${(await sendSignIn(user.email, wrong, { ip: "198.18.10.10" })).status}`,
  );
  // 3. While a page reads the session. Next.js would log what is thrown, with
  // its causes.
  failOnce("session");
  const thrown = await readCurrentUser(new Headers({ cookie })).catch(
    (error: Error) => error,
  );
  console.error(thrown);

  const account = await db.account.findFirstOrThrow();
  const secrets = {
    password: user.password,
    wrongPassword: wrong,
    newPassword: "the-new-password-do-not-log",
    activationToken: token,
    activationTokenHash: hashToken(token),
    passwordHash: account.password ?? "",
    sessionToken: decodeURIComponent(cookie.split("=")[1] ?? "").split(".")[0],
    email: user.email,
    connectionString: process.env.DATABASE_URL ?? "",
    authSecret: process.env.BETTER_AUTH_SECRET ?? "",
  };
  for (const [name, secret] of Object.entries(secrets)) {
    expect(secret?.length, name).toBeGreaterThan(10);
    expect(output().includes(secret as string), name).toBe(false);
  }
  // The capture works: the library did write some lines.
  expect(output()).toContain("[auth]");
  expect(output()).toContain("Authentication request failed: Error");
  expect(output()).toContain("Session lookup failed: Error");
  expect(failures).toEqual(["500", "500"]);
});
