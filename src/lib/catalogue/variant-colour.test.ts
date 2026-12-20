import { describe, expect, test } from "vitest";
import { variantColourProblem } from "@/lib/catalogue/variant-colour";

const articleColourIds = ["red", "blue"];

describe("variantColourProblem", () => {
  test("an article that counts per size only takes no colour", () => {
    const base = { stockByColour: false, articleColourIds, archived: false };
    expect(variantColourProblem({ ...base, colourId: null })).toBeNull();
    expect(variantColourProblem({ ...base, colourId: "red" })).toBe(
      "colour-not-allowed",
    );
  });

  test("an article that counts by colour asks for one of its colours", () => {
    const base = { stockByColour: true, articleColourIds, archived: false };
    expect(variantColourProblem({ ...base, colourId: "red" })).toBeNull();
    expect(variantColourProblem({ ...base, colourId: null })).toBe(
      "colour-required",
    );
    expect(variantColourProblem({ ...base, colourId: "green" })).toBe(
      "colour-not-of-article",
    );
  });

  test("an archived variant may have no colour, but not a foreign one", () => {
    const base = { stockByColour: true, articleColourIds, archived: true };
    expect(variantColourProblem({ ...base, colourId: null })).toBeNull();
    expect(variantColourProblem({ ...base, colourId: "green" })).toBe(
      "colour-not-of-article",
    );
  });
});
