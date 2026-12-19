import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  articleModelSchema,
  articleModelUpdateSchema,
  catalogueFieldErrors,
  newVariantSchema,
  variantUpdateSchema,
} from "@/lib/catalogue/catalogue-schemas";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { largestColourCount, startingColourIds } from "@/lib/catalogue/colors";

const modelId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";
const variantId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f";

const variant = {
  sizeValue: "7",
  sizeType: "AGE",
  sortOrder: 1,
  totalQty: 5,
};

describe("articleModelSchema", () => {
  test("normalizes the name and starts with no colour", () => {
    expect(
      articleModelSchema.parse({
        name: "  Tutus\u200B\u00A0 rouges ",
        category: startingCategoryIds.BOTTOM,
      }),
    ).toEqual({
      name: "Tutus rouges",
      category: startingCategoryIds.BOTTOM,
      colors: [],
    });
  });

  test("keeps each colour id once", () => {
    expect(
      articleModelSchema.parse({
        name: "Tutus",
        category: startingCategoryIds.BOTTOM,
        colors: [
          startingColourIds.BLUE,
          startingColourIds.RED,
          startingColourIds.BLUE,
        ],
      }).colors,
    ).toEqual([startingColourIds.BLUE, startingColourIds.RED]);
  });

  test("refuses more colours than an article can hold", () => {
    const result = articleModelSchema.safeParse({
      name: "Tutus",
      category: startingCategoryIds.BOTTOM,
      colors: Array.from({ length: largestColourCount + 1 }, () =>
        randomUUID(),
      ),
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      `Un article ne peut pas porter plus de ${largestColourCount} couleurs.`,
    );
  });

  test("refuses an id that is not a colour", () => {
    const result = articleModelSchema.safeParse({
      name: "Tutus",
      category: startingCategoryIds.BOTTOM,
      colors: ["TURQUOISE"],
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Choisissez une couleur de la liste.",
    );
  });

  test.each(["", " ", "\u200B", "\u00A0", "\t\n", "\u0000", "\u0085"])(
    "refuses the blank name %j",
    (name) => {
      const result = articleModelSchema.safeParse({
        name,
        category: startingCategoryIds.TOP,
      });

      expect(result.error?.issues.map((issue) => issue.message)).toContain(
        "Saisissez un nom.",
      );
    },
  );

  test("refuses a name that is too long and an unknown or old category", () => {
    const result = articleModelSchema.safeParse({
      name: "a".repeat(101),
      category: "HAT",
    });

    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "Le nom doit contenir au plus 100 caractères.",
      "Choisissez une catégorie.",
    ]);
    // A link may still carry the old enum value: no category is chosen from it.
    for (const category of ["TOP", "BOTTOM", "DRESS_JUMPSUIT", ""]) {
      expect(
        articleModelSchema.safeParse({ name: "Tutus", category }).success,
      ).toBe(false);
    }
  });

  // An article cannot be saved without a category
  // (docs/DECISIONS.md, 067).
  test("refuses an article without a category", () => {
    const result = articleModelSchema.safeParse({ name: "Tutus" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(catalogueFieldErrors(result.error)).toEqual({
        category: "Choisissez une catégorie.",
      });
    }
  });

  test("an update names the model and states its colours", () => {
    const update = articleModelUpdateSchema.parse({
      articleModelId: modelId,
      name: "Tutus",
      category: startingCategoryIds.TOP,
      colors: [startingColourIds.RED],
    });

    expect(update).toEqual({
      articleModelId: modelId,
      name: "Tutus",
      category: startingCategoryIds.TOP,
      colors: [startingColourIds.RED],
    });
    expect(
      articleModelUpdateSchema.safeParse({ ...update, articleModelId: "1" })
        .success,
    ).toBe(false);
  });

  // An update replaces the colours: a request that names none would delete them.
  test("refuses an update that names no colours at all", () => {
    const result = articleModelUpdateSchema.safeParse({
      articleModelId: modelId,
      name: "Tutus",
      category: startingCategoryIds.TOP,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(catalogueFieldErrors(result.error)).toEqual({
        colors: "Choisissez une couleur de la liste.",
      });
    }
  });

  test("accepts an update with no colours, which clears them", () => {
    expect(
      articleModelUpdateSchema.parse({
        articleModelId: modelId,
        name: "Tutus",
        category: startingCategoryIds.TOP,
        colors: [],
      }).colors,
    ).toEqual([]);
  });
});

describe("variant schemas", () => {
  test("takes a value of the chosen type and turns form strings into numbers", () => {
    expect(
      newVariantSchema.parse({
        articleModelId: modelId,
        sizeValue: "7",
        sizeType: "AGE",
        sortOrder: "2",
        totalQty: "12",
      }),
    ).toEqual({
      articleModelId: modelId,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 2,
      totalQty: 12,
    });
  });

  test("a variant carries no colour", () => {
    expect(
      newVariantSchema.parse({
        ...variant,
        articleModelId: modelId,
        colors: [startingColourIds.RED],
      }),
    ).toEqual({ ...variant, articleModelId: modelId });
  });

  test("refuses the removed colour type", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      articleModelId: modelId,
      sizeType: "COLOR",
      sizeValue: null,
    });

    expect(result.success).toBe(false);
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
      articleModelId: modelId,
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
      articleModelId: modelId,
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
      articleModelId: modelId,
      ...change,
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      message,
    );
  });

  test("an update also carries the total the form showed", () => {
    expect(
      variantUpdateSchema.parse({
        ...variant,
        variantId,
        totalQty: "7",
        previousTotal: "5",
      }),
    ).toEqual({
      ...variant,
      variantId,
      totalQty: 7,
      previousTotal: 5,
    });
  });
});

describe("catalogueFieldErrors", () => {
  test("keeps the first message of each form field", () => {
    const result = articleModelSchema.safeParse({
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
          { path: ["articleModelId"], message: "bad id" },
          { path: [0, "sizeValue"], message: "bad value" },
        ],
      }),
    ).toEqual({});
  });

  test("shows a colour message on the colours field", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      articleModelId: modelId,
      colors: ["not-a-colour"],
    });
    expect(result.success).toBe(true);

    const model = articleModelUpdateSchema.safeParse({
      articleModelId: modelId,
      name: "Tutus",
      category: startingCategoryIds.TOP,
    });
    if (model.success) {
      throw new Error("the schema accepted the form");
    }

    expect(catalogueFieldErrors(model.error)).toEqual({
      colors: "Choisissez une couleur de la liste.",
    });
  });

  test("shows a size message on the size field", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      articleModelId: modelId,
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
