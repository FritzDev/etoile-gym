import { describe, expect, test } from "vitest";
import {
  largestVariantLabelLength,
  sameColours,
  sortColours,
  startingColourIds,
  startingColours,
} from "@/lib/catalogue/colors";

describe("the 17 starting colours", () => {
  test("keep the French names and the filter order of the fixed list", () => {
    expect(startingColours).toHaveLength(17);
    expect(startingColours.map(({ name }) => name)).toEqual([
      "Noir",
      "Blanc",
      "Gris",
      "Argenté",
      "Doré",
      "Beige",
      "Marron",
      "Rouge",
      "Rose",
      "Orange",
      "Jaune",
      "Vert",
      "Kaki",
      "Bleu",
      "Bleu marine",
      "Violet",
      "Multicolore",
    ]);
    expect(startingColours.map(({ sortOrder }) => sortOrder)).toEqual(
      startingColours.map((_, index) => index),
    );
  });

  test("have fixed ids and a valid swatch", () => {
    expect(new Set(startingColours.map(({ id }) => id)).size).toBe(17);
    expect(new Set(startingColours.map(({ hex }) => hex)).size).toBe(17);
    for (const { id, hex } of startingColours) {
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(startingColourIds.RED).toBe(startingColours[7]?.id);
    expect(startingColourIds.NAVY).toBe(startingColours[14]?.id);
  });
});

describe("sortColours", () => {
  test("puts the colours in the list's order and keeps the rows", () => {
    const navy = startingColours.find(({ key }) => key === "NAVY");
    const red = startingColours.find(({ key }) => key === "RED");
    const black = startingColours.find(({ key }) => key === "BLACK");
    if (!navy || !red || !black) {
      throw new Error("a starting colour is missing");
    }

    expect(sortColours([navy, red, black])).toEqual([black, red, navy]);
    expect(sortColours([])).toEqual([]);
  });

  test("orders colours that share a rank by their French name", () => {
    const first = { id: "b", name: "Zèbre", sortOrder: 3 };
    const second = { id: "a", name: "Abeille", sortOrder: 3 };

    expect(sortColours([first, second])).toEqual([second, first]);
  });
});

describe("sameColours", () => {
  test("compares the colours, not the order they were read in", () => {
    expect(
      sameColours([{ id: "r" }, { id: "b" }], [{ id: "b" }, { id: "r" }]),
    ).toBe(true);
    expect(sameColours([{ id: "r" }], [{ id: "r" }, { id: "b" }])).toBe(false);
    expect(sameColours([], [])).toBe(true);
  });
});

describe("largestVariantLabelLength", () => {
  test("leaves room for a name of 50 characters per colour", () => {
    expect(largestVariantLabelLength).toBeGreaterThanOrEqual(50 * 2 + 2);
  });
});
