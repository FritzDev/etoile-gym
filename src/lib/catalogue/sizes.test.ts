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

  test("every type has a list: there is no colour type", () => {
    expect(sizeValuesFor("AGE")).toBe(ageValues);
    expect(sizeValuesFor("CUSTOM")).toBe(customValues);
    expect(Object.keys(sizeValues)).toEqual([
      "AGE",
      "LETTER",
      "NUMBER",
      "ONE_SIZE",
      "CUSTOM",
    ]);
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
    expect(isSizeValue("NUMBER", "33")).toBe(false);
  });

  test("ranks follow the list, and an absent value sorts last", () => {
    expect(sizeValueRank("AGE", "2")).toBe(0);
    expect(sizeValueRank("AGE", "16")).toBe(14);
    expect(sizeValueRank("LETTER", "2XL")).toBe(5);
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

  test("names a variant by its size, never by a colour", () => {
    expect(variantLabel({ sizeType: "AGE", sizeValue: "7" })).toBe("7 ans");
    expect(variantLabel({ sizeType: "LETTER", sizeValue: "S" })).toBe("S");
    expect(variantLabel({ sizeType: "AGE", sizeValue: null })).toBe("");
  });

  test("derives it from a row read with the label select", () => {
    expect(
      toVariantLabelFromRow({ sizeType: "ONE_SIZE", sizeValue: "CHILD" }),
    ).toBe("TU enfant");
  });

  test("caps a stored label at the longest one a list derives", () => {
    expect(largestVariantLabelLength).toBeGreaterThanOrEqual(
      "TU adulte".length,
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
  });
});
