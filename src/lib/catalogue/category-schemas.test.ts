// The shared schemas of the category screens: a name with one spelling, and a
// symbol that is one emoji (docs/DECISIONS.md, 067).
import { describe, expect, test } from "vitest";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import {
  categoryFieldErrors,
  categorySchema,
  categoryUpdateSchema,
} from "@/lib/catalogue/category-schemas";

describe("categorySchema", () => {
  test("normalizes the name and keeps the symbol", () => {
    expect(
      categorySchema.parse({
        name: "  Chapeaux\u200B\u00A0 fleuris ",
        symbol: "🎩",
      }),
    ).toEqual({ name: "Chapeaux fleuris", symbol: "🎩" });
  });

  test("accepts the symbols an emoji keyboard offers", () => {
    for (const symbol of [
      "👖",
      "🎀",
      // A variation selector, a skin tone and a ZWJ sequence.
      "❤️",
      "👍🏽",
      "👨‍👩‍👧‍👦",
      // A flag is two regional indicators, still one emoji, and a nation's
      // own flag a tag sequence.
      "🇫🇷",
      "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
      // A keycap is a digit or # or * with its enclosing key.
      "1️⃣",
      "#️⃣",
      "*\uFE0F\u20E3",
    ]) {
      expect(
        categorySchema.safeParse({ name: "Catégorie", symbol }).success,
        symbol,
      ).toBe(true);
    }
  });

  test.each([
    ["nothing", ""],
    ["spaces", "  "],
    ["two emoji", "👖👕"],
    ["an emoji and a word", "👗 robes"],
    ["a word", "robe"],
    ["more than one emoji's worth of characters", "👜".repeat(17)],
  ])("refuses a symbol that is %s", (_case, symbol) => {
    const result = categorySchema.safeParse({ name: "Catégorie", symbol });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        symbol === "" || symbol === "  "
          ? "Choisissez un symbole (un emoji)."
          : "Le symbole doit être un seul emoji.",
      );
    }
  });

  test.each(["", " ", "\u200B", "\u00A0", "\t\n"])(
    "refuses the blank name %j",
    (name) => {
      const result = categorySchema.safeParse({ name, symbol: "👖" });

      expect(result.error?.issues.map((issue) => issue.message)).toContain(
        "Saisissez le nom de la catégorie.",
      );
    },
  );

  test("refuses a name longer than 50 characters", () => {
    const result = categorySchema.safeParse({
      name: "a".repeat(51),
      symbol: "👖",
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Le nom de la catégorie doit contenir au plus 50 caractères.",
    );
  });

  test("carries the first message for each field", () => {
    const result = categorySchema.safeParse({ name: "", symbol: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(categoryFieldErrors(result.error)).toEqual({
        name: "Saisissez le nom de la catégorie.",
        symbol: "Choisissez un symbole (un emoji).",
      });
    }
  });

  test("keeps the first message of a field and ignores other paths", () => {
    expect(
      categoryFieldErrors({
        issues: [
          { path: ["name"], message: "premier" },
          { path: ["name"], message: "second" },
          { path: ["direction"], message: "pas un champ du formulaire" },
          { path: [0], message: "pas un nom de champ" },
        ],
      }),
    ).toEqual({ name: "premier" });
  });
});

describe("categoryUpdateSchema", () => {
  test("names the category it changes", () => {
    expect(
      categoryUpdateSchema.parse({
        categoryId: startingCategoryIds.BOTTOM,
        name: "Bas",
        symbol: "👖",
      }),
    ).toEqual({
      categoryId: startingCategoryIds.BOTTOM,
      name: "Bas",
      symbol: "👖",
    });
    expect(
      categoryUpdateSchema.safeParse({
        categoryId: "not-an-id",
        name: "Bas",
        symbol: "👖",
      }).success,
    ).toBe(false);
  });
});
