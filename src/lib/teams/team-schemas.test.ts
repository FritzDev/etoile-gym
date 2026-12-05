import { describe, expect, test } from "vitest";
import {
  teamAccountSchema,
  teamFieldErrors,
  teamSchema,
  teamTargetSchema,
  teamUpdateSchema,
} from "@/lib/teams/team-schemas";

const teamId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";

describe("teamSchema", () => {
  test("keeps one spelling of a name", () => {
    expect(
      teamSchema.parse({ name: "  Poussines\u00A0\u200B — pirates " }),
    ).toEqual({ name: "Poussines — pirates" });
  });

  test.each([
    ["blank", " ", "Saisissez le nom de l’équipe."],
    ["invisible", "\u200B", "Saisissez le nom de l’équipe."],
    [
      "too long",
      "a".repeat(101),
      "Le nom de l’équipe doit contenir au plus 100 caractères.",
    ],
  ])("refuses a %s name with a French message", (_case, name, message) => {
    const result = teamSchema.safeParse({ name });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      message,
    );
  });

  test("drops fields it does not know", () => {
    expect(teamSchema.parse({ name: "Benjamins", id: teamId })).toEqual({
      name: "Benjamins",
    });
  });
});

describe("the schemas that name a team", () => {
  test("accept a team id", () => {
    expect(teamTargetSchema.parse({ teamId })).toEqual({ teamId });
    expect(teamUpdateSchema.parse({ teamId, name: "Minimes" })).toEqual({
      teamId,
      name: "Minimes",
    });
  });

  test("an account link needs two ids and the team's version", () => {
    const version = "2026-12-01T10:00:00.000Z";
    expect(
      teamAccountSchema.parse({ teamId, userId: teamId, version }),
    ).toEqual({
      teamId,
      userId: teamId,
      version,
    });

    expect(
      teamAccountSchema.safeParse({ teamId, userId: "x", version }).success,
    ).toBe(false);
    expect(
      teamAccountSchema.safeParse({ teamId, userId: teamId, version: "today" })
        .success,
    ).toBe(false);
  });

  test.each([undefined, "", "1", "' OR 1=1 --", ["a"], { not: teamId }])(
    "refuse %j as a team id",
    (value) => {
      expect(teamTargetSchema.safeParse({ teamId: value }).success).toBe(false);
    },
  );

  test("keeps the first message for the name field", () => {
    const result = teamUpdateSchema.safeParse({ teamId, name: " " });
    if (result.success) {
      throw new Error("the schema accepted a blank name");
    }

    expect(teamFieldErrors(result.error)).toEqual({
      name: "Saisissez le nom de l’équipe.",
    });
  });
});
