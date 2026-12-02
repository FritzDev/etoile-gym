import { describe, expect, test } from "vitest";
import {
  accountSchema,
  accountTargetSchema,
  accountUpdateSchema,
} from "@/lib/accounts/account-schemas";

const valid = {
  name: "Camille Exemple",
  email: "coach@example.com",
  role: "COACH",
  teamIds: [],
};
const userId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";

describe("accountSchema", () => {
  test("trims the name, and lowercases and trims the email", () => {
    expect(
      accountSchema.parse({
        ...valid,
        name: "  Camille Exemple ",
        email: " Coach@Example.COM ",
      }),
    ).toEqual(valid);
  });

  test.each([
    ["no name", { name: " " }, "Saisissez un nom."],
    ["a bad email", { email: "coach" }, "Saisissez une adresse e-mail valide."],
    [
      "an email that is too long",
      { email: `${"a".repeat(64)}@${"b".repeat(190)}.com` },
      "L’adresse e-mail est trop longue.",
    ],
    ["an unknown role", { role: "OWNER" }, "Choisissez un rôle."],
  ])("refuses %s with a French message", (_case, change, message) => {
    const result = accountSchema.safeParse({ ...valid, ...change });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      message,
    );
  });

  // The database lowercases only what the schema lets through.
  test.each(["éric@example.com", "İpek@example.com"])(
    "refuses an address that is not ASCII: %s",
    (email) => {
      expect(accountSchema.safeParse({ ...valid, email }).success).toBe(false);
    },
  );

  test("drops fields it does not know", () => {
    expect(
      accountSchema.parse({ ...valid, deactivatedAt: null, id: userId }),
    ).toEqual(valid);
  });
});

describe("the teams of an account", () => {
  const teamId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";

  test("defaults to none, and keeps a list of team ids", () => {
    expect(accountSchema.parse(valid).teamIds).toEqual([]);
    expect(
      accountSchema.parse({ ...valid, teamIds: [teamId] }).teamIds,
    ).toEqual([teamId]);
  });

  test("an update without teamIds leaves the teams alone, not empty", () => {
    const parsed = accountUpdateSchema.parse({
      name: valid.name,
      email: valid.email,
      role: "COACH",
      userId,
      version: "2026-12-01T10:00:00.000Z",
    });

    expect(parsed.teamIds).toBeUndefined();
  });

  test("refuses a duplicate team and something that is not a team id", () => {
    expect(
      accountSchema
        .safeParse({ ...valid, teamIds: [teamId, teamId] })
        .error?.issues.map((issue) => issue.message),
    ).toContain("Chaque équipe ne peut être choisie qu’une fois.");
    expect(
      accountSchema.safeParse({ ...valid, teamIds: ["Poussines"] }).success,
    ).toBe(false);
  });

  test("refuses a team on an admin", () => {
    expect(
      accountSchema
        .safeParse({ ...valid, role: "ADMIN", teamIds: [teamId] })
        .error?.issues.map((issue) => issue.message),
    ).toContain("Un gestionnaire n’a pas d’équipe.");
  });
});

describe("the schemas that name an account", () => {
  test("accept an account id", () => {
    expect(accountTargetSchema.parse({ userId })).toEqual({ userId });
  });

  test.each([undefined, "", "1", "' OR 1=1 --", ["a"], { not: userId }])(
    "refuse %j as an account id",
    (value) => {
      expect(accountTargetSchema.safeParse({ userId: value }).success).toBe(
        false,
      );
    },
  );

  test.each([undefined, "", "yesterday", "2026-11-29"])(
    "refuse an edit without a real version: %j",
    (version) => {
      expect(
        accountUpdateSchema.safeParse({ ...valid, userId, version }).success,
      ).toBe(false);
    },
  );
});
