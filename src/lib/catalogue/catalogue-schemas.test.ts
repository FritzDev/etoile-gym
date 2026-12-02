import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  catalogueFieldErrors,
  costumeModelSchema,
  costumeModelUpdateSchema,
  newVariantSchema,
  variantUpdateSchema,
} from "@/lib/catalogue/catalogue-schemas";
import { largestColourCount, startingColourIds } from "@/lib/catalogue/colors";

const modelId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";
const variantId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f";

const variant = {
  sizeValue: "7",
  sizeType: "AGE",
  sortOrder: 1,
  totalQty: 5,
};

describe("costumeModelSchema", () => {
  test("normalizes the name", () => {
    expect(
      costumeModelSchema.parse({
        name: "  Tutus\u200B\u00A0 rouges ",
        category: "BOTTOM",
      }),
    ).toEqual({ name: "Tutus rouges", category: "BOTTOM" });
  });

  test.each(["", " ", "\u200B", "\u00A0", "\t\n", "\u0000", "\u0085"])(
    "refuses the blank name %j",
    (name) => {
      const result = costumeModelSchema.safeParse({ name, category: "TOP" });

      expect(result.error?.issues.map((issue) => issue.message)).toContain(
        "Saisissez un nom.",
      );
    },
  );

  test("refuses a name that is too long and an unknown category", () => {
    const result = costumeModelSchema.safeParse({
      name: "a".repeat(101),
      category: "HAT",
    });

    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "Le nom doit contenir au plus 100 caractères.",
      "Choisissez une catégorie.",
    ]);
  });

  test("an update names the model", () => {
    const update = costumeModelUpdateSchema.parse({
      costumeModelId: modelId,
      name: "Tutus",
      category: "TOP",
    });

    expect(update).toEqual({
      costumeModelId: modelId,
      name: "Tutus",
      category: "TOP",
    });
    expect(
      costumeModelUpdateSchema.safeParse({ ...update, costumeModelId: "1" })
        .success,
    ).toBe(false);
  });
});

describe("variant schemas", () => {
  test("takes a value of the chosen type and turns form strings into numbers", () => {
    expect(
      newVariantSchema.parse({
        costumeModelId: modelId,
        sizeValue: "7",
        sizeType: "AGE",
        sortOrder: "2",
        totalQty: "12",
      }),
    ).toEqual({
      costumeModelId: modelId,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 2,
      totalQty: 12,
      colors: [],
    });
  });

  test("keeps each colour id once", () => {
    expect(
      newVariantSchema.parse({
        ...variant,
        costumeModelId: modelId,
        colors: [
          startingColourIds.BLUE,
          startingColourIds.RED,
          startingColourIds.BLUE,
        ],
      }).colors,
    ).toEqual([startingColourIds.BLUE, startingColourIds.RED]);
  });

  test("refuses more colours than a variant's label can hold", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      sizeType: "COLOR",
      sizeValue: null,
      colors: Array.from({ length: largestColourCount + 1 }, () =>
        randomUUID(),
      ),
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      `Une taille ne peut pas porter plus de ${largestColourCount} couleurs.`,
    );
  });

  test("refuses an id that is not a colour", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      colors: ["TURQUOISE"],
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Choisissez une couleur de la liste.",
    );
  });

  test("a colour variant needs a colour, and names no size value", () => {
    const noColour = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      sizeType: "COLOR",
      sizeValue: null,
    });

    expect(noColour.error?.issues.map((issue) => issue.message)).toContain(
      "Choisissez au moins une couleur.",
    );
    expect(
      newVariantSchema.safeParse({
        ...variant,
        costumeModelId: modelId,
        sizeType: "COLOR",
        sizeValue: null,
        colors: [startingColourIds.ORANGE],
      }).success,
    ).toBe(true);
    expect(
      newVariantSchema
        .safeParse({
          ...variant,
          costumeModelId: modelId,
          sizeType: "COLOR",
          sizeValue: "7",
          colors: [startingColourIds.ORANGE],
        })
        .error?.issues.map((issue) => issue.message),
    ).toContain("Une taille de type couleur n’a pas de valeur.");
    expect(
      newVariantSchema.safeParse({
        ...variant,
        costumeModelId: modelId,
        sizeType: "AGE",
      }).success,
    ).toBe(true);
  });

  test.each([
    ["missing", undefined, "Choisissez une taille."],
    ["empty", "", "Choisissez une taille."],
    ["a free label", "7 ans", "Choisissez une taille de la liste de ce type."],
    [
      "a value of another type",
      "S",
      "Choisissez une taille de la liste de ce type.",
    ],
    [
      "a number outside the list",
      "31",
      "Choisissez une taille de la liste de ce type.",
    ],
  ])("refuses %s as an age", (_name, sizeValue, message) => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      sizeValue,
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      message,
    );
  });

  test.each([
    ["letter", "LETTER", "XL", true],
    ["number", "NUMBER", "34", true],
    ["one size adult", "ONE_SIZE", "ADULT", true],
    ["one size child", "ONE_SIZE", "CHILD", true],
    ["custom", "CUSTOM", "CUSTOM", true],
    ["odd number", "NUMBER", "35", false],
    ["unknown one size", "ONE_SIZE", "TU", false],
  ])("the %s type accepts %s: %s", (_name, sizeType, sizeValue, accepted) => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      sizeType,
      sizeValue,
    });

    expect(result.success).toBe(accepted);
  });

  test.each([
    ["blank order", { sortOrder: "" }, "Saisissez un ordre."],
    ["fractional order", { sortOrder: "1.5" }, "Saisissez un ordre."],
    ["negative order", { sortOrder: -1 }, "L’ordre ne peut pas être négatif."],
    [
      "order above int4",
      { sortOrder: 2_147_483_648 },
      "L’ordre est trop grand.",
    ],
    ["blank quantity", { totalQty: "" }, "Saisissez une quantité."],
    ["fractional quantity", { totalQty: "2.5" }, "Saisissez une quantité."],
    [
      "negative quantity",
      { totalQty: -2 },
      "La quantité ne peut pas être négative.",
    ],
    [
      "quantity above int4",
      { totalQty: 2_147_483_648 },
      "La quantité est trop grande.",
    ],
  ])("refuses a %s", (_name, change, message) => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      ...change,
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      message,
    );
  });

  test("an update also carries the total the form showed", () => {
    const result = variantUpdateSchema.safeParse({
      ...variant,
      variantId,
      totalQty: "7",
      previousTotal: "5",
      colors: [startingColourIds.BLUE],
    });

    expect(result.data).toEqual({
      ...variant,
      variantId,
      totalQty: 7,
      previousTotal: 5,
      colors: [startingColourIds.BLUE],
    });
    expect(
      variantUpdateSchema.safeParse({
        ...variant,
        variantId,
        colors: [],
      }).success,
    ).toBe(false);
  });

  // An update replaces the colours: a request that names none would delete them.
  test("refuses an update that names no colours at all", () => {
    const result = variantUpdateSchema.safeParse({
      ...variant,
      variantId,
      previousTotal: 5,
    });
    if (result.success) {
      throw new Error("the schema accepted the update");
    }

    expect(catalogueFieldErrors(result.error)).toEqual({
      colors: "Choisissez une couleur de la liste.",
    });
  });

  test("accepts an update with no colours, which clears them", () => {
    expect(
      variantUpdateSchema.parse({
        ...variant,
        variantId,
        previousTotal: 5,
        colors: [],
      }).colors,
    ).toEqual([]);
  });
});

describe("catalogueFieldErrors", () => {
  test("keeps the first message of each form field", () => {
    const result = costumeModelSchema.safeParse({
      name: "",
      category: "HAT",
    });
    if (result.success) {
      throw new Error("the schema accepted the form");
    }

    expect(catalogueFieldErrors(result.error)).toEqual({
      name: "Saisissez un nom.",
      category: "Choisissez une catégorie.",
    });
  });

  test("ignores a path that no field shows", () => {
    expect(
      catalogueFieldErrors({
        issues: [
          { path: ["costumeModelId"], message: "bad id" },
          { path: [0, "sizeValue"], message: "bad value" },
        ],
      }),
    ).toEqual({});
  });

  test("shows a colour message on the colours field", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      sizeType: "COLOR",
      sizeValue: null,
    });
    if (result.success) {
      throw new Error("the schema accepted the form");
    }

    expect(catalogueFieldErrors(result.error)).toEqual({
      colors: "Choisissez au moins une couleur.",
    });
  });

  test("shows a size message on the size field", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      sizeValue: "7 ans",
    });
    if (result.success) {
      throw new Error("the schema accepted the form");
    }

    expect(catalogueFieldErrors(result.error)).toEqual({
      sizeValue: "Choisissez une taille de la liste de ce type.",
    });
  });
});
