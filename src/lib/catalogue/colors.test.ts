import { describe, expect, test } from "vitest";
import { Color } from "@/generated/prisma/enums";
import {
  colorLabels,
  colors,
  sameColors,
  sortColors,
} from "@/lib/catalogue/colors";

describe("the fixed list of colours", () => {
  test("has every database value, in the same order", () => {
    expect([...colors]).toEqual(Object.values(Color));
  });

  test("names each colour in French", () => {
    expect(colors).toHaveLength(17);
    expect(colorLabels.RED).toBe("Rouge");
    expect(colorLabels.NAVY).toBe("Bleu marine");
    expect(colorLabels.MULTICOLOUR).toBe("Multicolore");
  });
});

describe("sortColors", () => {
  test("puts the colours in the list's order and drops nothing", () => {
    expect(sortColors(["NAVY", "RED", "BLACK"])).toEqual([
      "BLACK",
      "RED",
      "NAVY",
    ]);
    expect(sortColors([])).toEqual([]);
  });
});

describe("sameColors", () => {
  test("compares the colours, not the order they were read in", () => {
    expect(sameColors(["RED", "BLUE"], ["BLUE", "RED"])).toBe(true);
    expect(sameColors(["RED"], ["RED", "BLUE"])).toBe(false);
    expect(sameColors([], [])).toBe(true);
  });
});
