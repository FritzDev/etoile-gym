import { describe, expect, test } from "vitest";
import type { SizeType } from "@/generated/prisma/enums";
import {
  ageValues,
  compareVariantOrder,
  customValues,
  isSizeValue,
  labelWithSizeWord,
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

describe("labelWithSizeWord", () => {
  test("writes « Taille » before a size only", () => {
    expect(labelWithSizeWord("8 ans")).toBe("Taille 8 ans");
    expect(labelWithSizeWord("M · Rouge")).toBe("Taille M · Rouge");
    expect(labelWithSizeWord("TU adulte")).toBe("Taille TU adulte");
    expect(labelWithSizeWord("Rouge")).toBe("Rouge");
    expect(labelWithSizeWord("Sans taille")).toBe("Sans taille");
    expect(labelWithSizeWord("Sur mesure · Bleu")).toBe("Sur mesure · Bleu");
  });
});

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
      "NONE",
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
    expect(isSizeValue("LETTER", "7")).toBe(false);
    expect(isSizeValue("NUMBER", "33")).toBe(false);
  });

  test("ranks follow the list, and an unknown value sorts last", () => {
    expect(sizeValueRank("AGE", "2")).toBe(0);
    expect(sizeValueRank("AGE", "16")).toBe(ageValues.length - 1);
    // A range sorts just after its lower age.
    expect(sizeValueRank("AGE", "10-12")).toBeGreaterThan(
      sizeValueRank("AGE", "10"),
    );
    expect(sizeValueRank("AGE", "10-12")).toBeLessThan(
      sizeValueRank("AGE", "11"),
    );
    expect(sizeValueRank("LETTER", "2XL")).toBe(5);
    expect(sizeValueRank("AGE", "99")).toBe(ageValues.length);
  });
});

describe("the French labels", () => {
  test("derives them from the stored value", () => {
    expect(sizeValueLabel("AGE", "7")).toBe("7 ans");
    expect(sizeValueLabel("LETTER", "2XL")).toBe("2XL");
    expect(sizeValueLabel("NUMBER", "34")).toBe("34");
    expect(sizeValueLabel("ONE_SIZE", "ADULT")).toBe("TU adulte");
    expect(sizeValueLabel("ONE_SIZE", "CHILD")).toBe("TU enfant");
    expect(sizeValueLabel("AGE", "10-12")).toBe("10-12 ans");
    expect(sizeValueLabel("NONE", "NONE")).toBe("Sans taille");
    expect(sizeValueLabel("CUSTOM", "CUSTOM")).toBe("Sur mesure");
  });

  test("names a variant by its size when it has no colour", () => {
    expect(variantLabel({ sizeType: "AGE", sizeValue: "7" })).toBe("7 ans");
    expect(variantLabel({ sizeType: "LETTER", sizeValue: "S" })).toBe("S");
    expect(
      variantLabel({ sizeType: "AGE", sizeValue: "7", colourName: null }),
    ).toBe("7 ans");
  });

  test("adds the colour after the size", () => {
    expect(
      variantLabel({ sizeType: "AGE", sizeValue: "10", colourName: "Rouge" }),
    ).toBe("10 ans · Rouge");
  });

  test("names only the colour when the size is « Sans taille »", () => {
    expect(
      variantLabel({
        sizeType: "NONE",
        sizeValue: "NONE",
        colourName: "Rouge",
      }),
    ).toBe("Rouge");
    expect(variantLabel({ sizeType: "NONE", sizeValue: "NONE" })).toBe(
      "Sans taille",
    );
  });

  test("derives it from a row read with the label select", () => {
    expect(
      toVariantLabelFromRow({ sizeType: "ONE_SIZE", sizeValue: "CHILD" }),
    ).toBe("TU enfant");
    expect(
      toVariantLabelFromRow({
        sizeType: "ONE_SIZE",
        sizeValue: "CHILD",
        colour: { name: "Bleu marine" },
      }),
    ).toBe("TU enfant · Bleu marine");
  });

  test("caps a stored label at the longest one a list derives", () => {
    const longestColour = "é".repeat(50);
    for (const [sizeType, values] of Object.entries(sizeValues)) {
      for (const sizeValue of values) {
        expect(
          variantLabel({
            sizeType: sizeType as SizeType,
            sizeValue,
            colourName: longestColour,
          }).length,
        ).toBeLessThanOrEqual(largestVariantLabelLength);
      }
    }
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
