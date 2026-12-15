import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { activateAccount } from "@/app/(auth)/activate/actions";
import { issueActivationLink } from "@/lib/auth/activation-link";
import { db } from "@/lib/core/db";
import {
  appUrl,
  deactivate,
  sendSignIn,
} from "../../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));
afterEach(() => vi.restoreAllMocks());

const password = "a-new-long-password";

async function invitedCoach() {
  const user = await db.user.create({
    data: { name: "Camille Exemple", email: "coach@example.com" },
  });
  const { url } = await db.$transaction((tx) =>
    issueActivationLink(tx, { userId: user.id, appUrl }),
  );
  return { ...user, token: new URL(url).hash.slice(1) };
}

describe("activateAccount", () => {
  test("sets a password that Better Auth accepts at sign-in", async () => {
    const coach = await invitedCoach();

    const result = await activateAccount({ token: coach.token, password });

    expect(result).toEqual({ status: "done" });
    expect((await sendSignIn(coach.email, password)).status).toBe(200);
    const account = await db.account.findFirstOrThrow();
    expect(account.password).not.toContain(password);
  });

  // A Server Action is a public endpoint: it can receive anything.
  test.each([
    ["nothing", undefined],
    ["text", "token"],
    ["no token", { password }],
    ["a malformed token", { token: "abc", password }],
    ["a token that is not text", { token: ["a"], password }],
    ["a bad token and a short password", { token: "abc", password: "x" }],
    ["an unknown token", { token: "A".repeat(43), password }],
  ])("answers invalid-link for %s", async (_case, input) => {
    await invitedCoach();

    expect(await activateAccount(input)).toEqual({ status: "invalid-link" });

    expect(await db.account.count()).toBe(0);
  });

  test.each([
    ["too short", "short"],
    ["too long", "a".repeat(129)],
    ["common", "Password2026"],
    ["repeated", "aaaaaaaaaaaa"],
    ["sequential", "123456789012"],
    ["the account's name", "camille-2026-secret"],
    ["the part of its email before @", "coach-2026-secret"],
    ["not text", 1234567890123],
    ["missing", undefined],
  ])("refuses a password that is %s and keeps the link", async (_case, bad) => {
    const coach = await invitedCoach();

    const result = await activateAccount({
      token: coach.token,
      password: bad,
    });

    expect(result.status).toBe("invalid-password");
    expect(await activateAccount({ token: coach.token, password })).toEqual({
      status: "done",
    });
  });

  test.each([
    ["too short", "short", "au moins 12 caractères"],
    ["too long", "a".repeat(129), "au plus 128 caractères"],
    ["common", "Password2026", "trop courant"],
    ["repeated", "aaaaaaaaaaaa", "répéter"],
    ["sequential", "123456789012", "suite"],
    ["the account's name", "camille-2026-secret", "votre nom"],
    ["the email local part", "coach-2026-secret", "votre nom"],
  ])("names the refusal of %s in French", async (_case, bad, message) => {
    const coach = await invitedCoach();

    const result = await activateAccount({ token: coach.token, password: bad });

    expect(result).toMatchObject({
      status: "invalid-password",
      message: expect.stringContaining(message),
    });
  });

  test("takes no user id from its input", async () => {
    const coach = await invitedCoach();
    const other = await db.user.create({
      data: { name: "Other", email: "other@example.com", role: "ADMIN" },
    });

    await activateAccount({
      token: coach.token,
      password,
      userId: other.id,
      role: "ADMIN",
    });

    expect(await db.account.findMany()).toMatchObject([{ userId: coach.id }]);
    const stored = await db.user.findUniqueOrThrow({
      where: { id: coach.id },
    });
    expect(stored.role).toBe("COACH");
  });

  test("refuses a used link", async () => {
    const coach = await invitedCoach();
    await activateAccount({ token: coach.token, password });

    const result = await activateAccount({
      token: coach.token,
      password: "another-long-password",
    });

    expect(result).toEqual({ status: "invalid-link" });
    expect((await sendSignIn(coach.email, password)).status).toBe(200);
  });

  test("refuses the link of a deactivated account", async () => {
    const coach = await invitedCoach();
    await deactivate(coach.id);

    const result = await activateAccount({ token: coach.token, password });

    expect(result).toEqual({ status: "invalid-link" });
    expect(await db.account.count()).toBe(0);
  });

  test("sets one password when called many times at the same moment", async () => {
    const coach = await invitedCoach();
    const passwords = Array.from(
      { length: 10 },
      (_, index) => `simultaneous-password-${index}`,
    );

    const results = await Promise.all(
      passwords.map((candidate) =>
        activateAccount({ token: coach.token, password: candidate }),
      ),
    );

    const done = results.flatMap(({ status }, index) =>
      status === "done" ? [passwords[index]] : [],
    );
    expect(done).toHaveLength(1);
    expect(results.filter((r) => r.status === "invalid-link")).toHaveLength(9);
    expect(await db.account.count()).toBe(1);
    expect((await sendSignIn(coach.email, done[0] ?? "")).status).toBe(200);
    const loser = passwords.find((candidate) => candidate !== done[0]) ?? "";
    expect((await sendSignIn(coach.email, loser)).status).toBe(401);
  });

  test("answers failed and logs only the kind of an unexpected error", async () => {
    const coach = await invitedCoach();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db.activationToken, "findFirst").mockRejectedValue(
      Object.assign(new Error(coach.token), { code: "P1001" }),
    );

    const result = await activateAccount({ token: coach.token, password });

    expect(result).toEqual({ status: "failed" });
    expect(log.mock.calls).toEqual([["Activation failed: Error (P1001)"]]);
  });
});
