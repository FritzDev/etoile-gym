import { describe, expect, test } from "vitest";
import {
  catalogueFieldErrors,
  costumeModelSchema,
  costumeModelUpdateSchema,
  newVariantSchema,
  variantUpdateSchema,
} from "@/lib/catalogue/catalogue-schemas";

const modelId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";
const variantId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f";

const variant = {
  label: "7 ans",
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
  test("normalizes the label and turns form strings into whole numbers", () => {
    expect(
      newVariantSchema.parse({
        costumeModelId: modelId,
        label: "  7\u00A0ans\u200B ",
        sizeType: "AGE",
        sortOrder: "2",
        totalQty: "12",
      }),
    ).toEqual({
      costumeModelId: modelId,
      label: "7 ans",
      sizeType: "AGE",
      sortOrder: 2,
      totalQty: 12,
      colors: [],
    });
  });

  test("keeps each colour once, in the list's order", () => {
    expect(
      newVariantSchema.parse({
        ...variant,
        costumeModelId: modelId,
        colors: ["BLUE", "RED", "BLUE", "NAVY"],
      }).colors,
    ).toEqual(["RED", "BLUE", "NAVY"]);
  });

  test("refuses a colour that is not in the list", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      colors: ["TURQUOISE"],
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Choisissez une couleur de la liste.",
    );
  });

  test("a colour variant needs a colour, another type does not", () => {
    const colourType = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      sizeType: "COLOR",
    });

    expect(colourType.error?.issues.map((issue) => issue.message)).toContain(
      "Choisissez au moins une couleur.",
    );
    expect(
      newVariantSchema.safeParse({
        ...variant,
        costumeModelId: modelId,
        sizeType: "COLOR",
        colors: ["ORANGE"],
      }).success,
    ).toBe(true);
    expect(
      newVariantSchema.safeParse({
        ...variant,
        costumeModelId: modelId,
        sizeType: "AGE",
      }).success,
    ).toBe(true);
  });

  test.each(["", " ", "\u200B", "\u00A0", "\u0000", "\u0085"])(
    "refuses the blank label %j",
    (label) => {
      const result = newVariantSchema.safeParse({
        ...variant,
        costumeModelId: modelId,
        label,
      });

      expect(result.error?.issues.map((issue) => issue.message)).toContain(
        "Saisissez une taille.",
      );
    },
  );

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
      colors: ["BLUE"],
    });

    expect(result.data).toEqual({
      ...variant,
      variantId,
      totalQty: 7,
      previousTotal: 5,
      colors: ["BLUE"],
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
          { path: [0, "label"], message: "bad label" },
        ],
      }),
    ).toEqual({});
  });

  test("shows a colour message on the colours field", () => {
    const result = newVariantSchema.safeParse({
      ...variant,
      costumeModelId: modelId,
      sizeType: "COLOR",
    });
    if (result.success) {
      throw new Error("the schema accepted the form");
    }

    expect(catalogueFieldErrors(result.error)).toEqual({
      colors: "Choisissez au moins une couleur.",
    });
  });
});
