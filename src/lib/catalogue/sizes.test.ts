import { describe, expect, test } from "vitest";
import {
  ageValues,
  compareVariantOrder,
  customValues,
  isSizeValue,
  largestVariantLabelLength,
  letterValues,
  numberValues,
  oneSizeValues,
  sizeValueLabel,
  sizeValueRank,
  sizeValues,
  sizeValuesFor,
  toVariantLabelFromRow,
  variantLabel,
} from "@/lib/catalogue/sizes";

describe("the fixed size lists", () => {
  test("each type has its own values, in the list's order", () => {
    expect(ageValues[0]).toBe("2");
    expect(ageValues.at(-1)).toBe("16");
    expect(letterValues).toEqual(["XS", "S", "M", "L", "XL", "2XL", "3XL"]);
    expect(numberValues).toEqual([
      "32",
      "34",
      "36",
      "38",
      "40",
      "42",
      "44",
      "46",
      "48",
      "50",
    ]);
    expect(oneSizeValues).toEqual(["ADULT", "CHILD"]);
    expect(customValues).toEqual(["CUSTOM"]);
  });

  test("a colour variant has no list", () => {
    expect(sizeValuesFor("COLOR")).toEqual([]);
    expect(sizeValuesFor("AGE")).toBe(ageValues);
  });

  test("every value belongs to its own type only", () => {
    for (const [sizeType, values] of Object.entries(sizeValues)) {
      for (const value of values) {
        expect(isSizeValue(sizeType as keyof typeof sizeValues, value)).toBe(
          true,
        );
      }
    }
    expect(isSizeValue("AGE", "7 ans")).toBe(false);
    expect(isSizeValue("AGE", null)).toBe(false);
    expect(isSizeValue("LETTER", "7")).toBe(false);
    expect(isSizeValue("COLOR", "ADULT")).toBe(false);
    expect(isSizeValue("NUMBER", "33")).toBe(false);
  });

  test("ranks follow the list, and an absent value sorts last", () => {
    expect(sizeValueRank("AGE", "2")).toBe(0);
    expect(sizeValueRank("AGE", "16")).toBe(14);
    expect(sizeValueRank("LETTER", "2XL")).toBe(5);
    expect(sizeValueRank("COLOR", null)).toBe(0);
    expect(sizeValueRank("AGE", null)).toBe(0);
  });
});

describe("the French labels", () => {
  test("derives them from the stored value", () => {
    expect(sizeValueLabel("AGE", "7")).toBe("7 ans");
    expect(sizeValueLabel("LETTER", "2XL")).toBe("2XL");
    expect(sizeValueLabel("NUMBER", "34")).toBe("34");
    expect(sizeValueLabel("ONE_SIZE", "ADULT")).toBe("TU adulte");
    expect(sizeValueLabel("ONE_SIZE", "CHILD")).toBe("TU enfant");
    expect(sizeValueLabel("CUSTOM", "CUSTOM")).toBe("Sur mesure");
  });

  test("names a variant by its size or its colours", () => {
    expect(variantLabel({ sizeType: "AGE", sizeValue: "7", colors: [] })).toBe(
      "7 ans",
    );
    expect(
      variantLabel({
        sizeType: "COLOR",
        sizeValue: null,
        colors: ["NAVY", "RED"],
      }),
    ).toBe("Rouge, Bleu marine");
    expect(
      variantLabel({ sizeType: "COLOR", sizeValue: null, colors: [] }),
    ).toBe("Couleur");
  });

  test("derives it from colours read as rows", () => {
    expect(
      toVariantLabelFromRow({
        sizeType: "COLOR",
        sizeValue: null,
        colors: [{ color: "NAVY" }, { color: "RED" }],
      }),
    ).toBe("Rouge, Bleu marine");
  });

  test("caps the longest label at every colour joined", () => {
    expect(largestVariantLabelLength).toBeGreaterThan(50);
    expect(largestVariantLabelLength).toBe(
      variantLabel({
        sizeType: "COLOR",
        sizeValue: null,
        colors: [
          "BLACK",
          "WHITE",
          "GREY",
          "SILVER",
          "GOLD",
          "BEIGE",
          "BROWN",
          "RED",
          "PINK",
          "ORANGE",
          "YELLOW",
          "GREEN",
          "KHAKI",
          "BLUE",
          "NAVY",
          "PURPLE",
          "MULTICOLOUR",
        ],
      }).length,
    );
  });
});

describe("compareVariantOrder", () => {
  test("follows the list, then the label for equal ranks", () => {
    expect(
      compareVariantOrder(
        { sizeType: "AGE", sizeValue: "8", label: "8 ans" },
        { sizeType: "AGE", sizeValue: "10", label: "10 ans" },
      ),
    ).toBeLessThan(0);
    expect(
      compareVariantOrder(
        { sizeType: "ONE_SIZE", sizeValue: "ADULT", label: "TU adulte" },
        { sizeType: "ONE_SIZE", sizeValue: "CHILD", label: "TU enfant" },
      ),
    ).toBeLessThan(0);
    // Two colour variants share rank 0: their colour label decides.
    expect(
      compareVariantOrder(
        { sizeType: "COLOR", sizeValue: null, label: "Bleu marine" },
        { sizeType: "COLOR", sizeValue: null, label: "Rouge" },
      ),
    ).toBeLessThan(0);
  });
});
