import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { runCreateAdmin } from "@/lib/accounts/admin-cli";
import { createFirstAdminLink } from "@/lib/accounts/first-admin";
import { hashToken } from "@/lib/auth/activation-link";
import { db } from "@/lib/core/db";
import { emptyDatabase } from "../../../tests/support/empty-database";

const appUrl = "http://localhost:3000";
const databaseUrl = "postgresql://some-user:some-password@db.invalid/portal";
const email = "admin@example.com";

beforeEach(() => emptyDatabase(db));
afterEach(() => vi.restoreAllMocks());

// Runs the command with typed answers, and collects what it prints.
async function runCommand(answers: string[]) {
  const printed: string[] = [];
  const questions: string[] = [];
  const done = await runCreateAdmin({
    client: db,
    appUrl,
    databaseUrl,
    ask: async (question) => {
      questions.push(question);
      return answers[questions.length - 1] ?? "";
    },
    print: (line) => printed.push(line),
  });
  const output = printed.join("\n");
  const link = printed.find((line) => line.startsWith(`${appUrl}/activate#`));
  return { done, output, link, questions };
}

function addUser(
  data: Partial<{ email: string; role: "ADMIN" | "COACH" }> & {
    deactivatedAt?: Date;
  } = {},
) {
  return db.user.create({
    data: { name: "Camille Exemple", email, role: "ADMIN", ...data },
  });
}

describe("the first admin", () => {
  test("is created with a link valid 7 days", async () => {
    const before = Date.now();

    const { done, link } = await runCommand([
      " Admin@Example.com ",
      "Admin Exemple",
      "yes",
    ]);

    expect(done).toBe(true);
    expect(await db.user.findMany()).toMatchObject([
      { email, name: "Admin Exemple", role: "ADMIN", deactivatedAt: null },
    ]);
    const stored = await db.activationToken.findFirstOrThrow();
    expect(stored.tokenHash).toBe(hashToken(new URL(link ?? "").hash.slice(1)));
    const days = (stored.expiresAt.getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThanOrEqual(7);
    expect(days).toBeLessThan(7.001);
    // No password yet: only the link sets one.
    expect(await db.account.count()).toBe(0);
  });

  test("prints the link once, without any logger or database password", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(
      (method) => vi.spyOn(console, method),
    );

    const { link, output } = await runCommand([email, "Admin Exemple", "yes"]);

    const token = new URL(link ?? "").hash.slice(1);
    expect(output.split(token)).toHaveLength(2);
    expect(output).toContain("db.invalid:5432/portal");
    expect(output).not.toContain("some-password");
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  test.each(["", "y", "no"])("needs a typed yes, not %j", async (answer) => {
    const { done, link } = await runCommand([email, "Admin Exemple", answer]);

    expect(done).toBe(false);
    expect(link).toBeUndefined();
    expect(await db.user.count()).toBe(0);
  });

  test.each([
    [["not-an-email"], "not a valid email"],
    [[email, "  "], "1 to 100 characters"],
  ])("rejects invalid input: %j", async (answers, message) => {
    const { done, output } = await runCommand(answers);

    expect(done).toBe(false);
    expect(output).toContain(message);
    expect(await db.user.count()).toBe(0);
  });
});

describe("when an admin exists", () => {
  test("gives that admin a new link that replaces the earlier one", async () => {
    const first = await runCommand([email, "Admin Exemple", "yes"]);

    const second = await runCommand([email, "yes"]);

    expect(second.done).toBe(true);
    expect(second.link).not.toBe(first.link);
    // The name is not asked again.
    expect(second.questions).toHaveLength(2);
    expect(await db.user.count()).toBe(1);
    expect(await db.activationToken.count()).toBe(1);
  });

  test("refuses to create another admin", async () => {
    await addUser();

    const { done, output, link } = await runCommand([
      "second@example.com",
      "Second Exemple",
      "yes",
    ]);

    expect(done).toBe(false);
    expect(link).toBeUndefined();
    expect(output).toContain("An admin already exists");
    expect(await db.user.count()).toBe(1);
  });

  test.each([
    { data: { role: "COACH" as const }, role: "COACH", message: "coach" },
    {
      data: { deactivatedAt: new Date() },
      role: "ADMIN",
      message: "deactivated",
    },
  ])("refuses a $message account", async ({ data, role, message }) => {
    await addUser(data);

    const { done, output } = await runCommand([email, "yes"]);

    expect(done).toBe(false);
    expect(output).toContain(message);
    expect(await db.activationToken.count()).toBe(0);
    expect((await db.user.findFirstOrThrow()).role).toBe(role);
  });

  test("can create one again once no admin is active", async () => {
    await addUser({ deactivatedAt: new Date() });

    const { done } = await runCommand([
      "second@example.com",
      "Second Exemple",
      "yes",
    ]);

    expect(done).toBe(true);
  });

  test("decides again when it writes", async () => {
    // Another admin appears after the command has checked.
    await addUser({ email: "faster@example.com" });

    const result = await createFirstAdminLink(db, {
      email,
      name: "Admin Exemple",
      appUrl,
    });

    expect(result).toEqual({ status: "refused", reason: "admin-exists" });
    expect(await db.user.count()).toBe(1);
  });

  test("reports a refusal that appears while confirming", async () => {
    const printed: string[] = [];
    const answers = [email, "Admin Exemple", "yes"];

    const done = await runCreateAdmin({
      client: db,
      appUrl,
      databaseUrl,
      ask: async (question) => {
        if (question.startsWith("Type")) {
          await addUser({ email: "faster@example.com" });
        }
        return answers.shift() ?? "";
      },
      print: (line) => printed.push(line),
    });

    expect(done).toBe(false);
    expect(printed.join("\n")).toContain("An admin already exists");
  });
});
