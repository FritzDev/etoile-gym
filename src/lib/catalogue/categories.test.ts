import { describe, expect, test } from "vitest";
import {
  sortCategories,
  startingCategories,
  startingCategoryIds,
} from "@/lib/catalogue/categories";

describe("the four starting categories", () => {
  test("keep the French names, the symbols and the enum's order", () => {
    expect(startingCategories).toHaveLength(4);
    expect(
      startingCategories.map(({ name, symbol }) => ({ name, symbol })),
    ).toEqual([
      { name: "Bas", symbol: "👖" },
      { name: "Hauts", symbol: "👕" },
      { name: "Robes & combis", symbol: "👗" },
      // The one the enum never had (docs/DECISIONS.md, 067).
      { name: "Accessoires", symbol: "🎀" },
    ]);
    expect(startingCategories.map(({ sortOrder }) => sortOrder)).toEqual(
      startingCategories.map((_, index) => index),
    );
  });

  test("have fixed ids, and the enum's three point at their own row", () => {
    expect(new Set(startingCategories.map(({ id }) => id)).size).toBe(4);
    for (const { id } of startingCategories) {
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    }
    expect(startingCategoryIds.BOTTOM).toBe(startingCategories[0]?.id);
    expect(startingCategoryIds.TOP).toBe(startingCategories[1]?.id);
    expect(startingCategoryIds.DRESS_JUMPSUIT).toBe(startingCategories[2]?.id);
    expect(startingCategoryIds.ACCESSORIES).toBe(startingCategories[3]?.id);
  });
});

describe("sortCategories", () => {
  test("puts the categories in the list's order and keeps the rows", () => {
    const tops = startingCategories.find(({ key }) => key === "TOP");
    const bottoms = startingCategories.find(({ key }) => key === "BOTTOM");
    if (!tops || !bottoms) {
      throw new Error("a starting category is missing");
    }

    expect(sortCategories([tops, bottoms])).toEqual([bottoms, tops]);
    expect(sortCategories([])).toEqual([]);
  });

  test("orders categories that share a rank by their French name", () => {
    const first = { id: "b", name: "Zèbre", sortOrder: 3 };
    const second = { id: "a", name: "Abeille", sortOrder: 3 };

    expect(sortCategories([first, second])).toEqual([second, first]);
  });

  test("orders categories that share a rank and a name by their id", () => {
    const first = { id: "a", name: "Abeille", sortOrder: 3 };
    const second = { id: "b", name: "Abeille", sortOrder: 3 };

    expect(sortCategories([second, first])).toEqual([first, second]);
  });
});
