import { describe, expect, test } from "vitest";
import {
  type CatalogueModel,
  type CatalogueVariant,
  groupCatalogueSizes,
  hasActiveFilters,
  listCatalogueModels,
  matchesSearch,
  normalizeForSearch,
  parseCatalogueFilters,
  resolveCatalogueSize,
} from "@/lib/catalogue/catalogue-browse";

const baseVariant: CatalogueVariant = {
  id: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
  label: "7 ans",
  sizeType: "AGE",
  sortOrder: 0,
  totalQty: 3,
  availableQty: 3,
  outQty: 0,
};

function variant(overrides: Partial<CatalogueVariant>): CatalogueVariant {
  return { ...baseVariant, ...overrides };
}

function model(overrides: Partial<CatalogueModel>): CatalogueModel {
  return {
    id: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f",
    name: "Costume",
    category: "BOTTOM",
    variants: [],
    ...overrides,
  };
}

const noFilters = parseCatalogueFilters({});

describe("normalizeForSearch", () => {
  test.each([
    ["Tutus d’été", "tutus d'ete"],
    ["Tutus d´ete", "tutus d'ete"],
    ["Tutus d`ete", "tutus d'ete"],
    ["  ROBES ÉTOILÉES  ", "robes etoilees"],
    ["Cœur en fête", "coeur en fete"],
    ["Sæby", "saeby"],
    ["Deux   espaces", "deux espaces"],
  ])("turns %j into %j", (value, expected) => {
    expect(normalizeForSearch(value)).toBe(expected);
  });

  test("matches case and accents, and an empty search matches everything", () => {
    expect(matchesSearch("Tutus d’été", "TUTUS D'ETE")).toBe(true);
    expect(matchesSearch("Tutus d’été", "ete")).toBe(true);
    expect(matchesSearch("Tutus d’été", "hiver")).toBe(false);
    expect(matchesSearch("Tutus d’été", "  ")).toBe(true);
  });
});

describe("parseCatalogueFilters", () => {
  test("fills the defaults", () => {
    expect(noFilters).toEqual({
      search: "",
      category: null,
      size: null,
      availability: "all",
    });
    expect(hasActiveFilters(noFilters)).toBe(false);
  });

  test("takes the first value and the one spelling", () => {
    expect(
      parseCatalogueFilters({
        q: ["  Tutus\u200B ", "ignored"],
        category: ["TOP", "BOTTOM"],
        size: " 7\u00A0ans ",
        availability: "available",
      }),
    ).toEqual({
      search: "Tutus",
      category: "TOP",
      size: "7 ans",
      availability: "available",
    });
  });

  test("ignores an unknown category, size, or availability", () => {
    expect(
      parseCatalogueFilters({
        category: "SHOES",
        size: "",
        availability: "maybe",
      }),
    ).toEqual({
      search: "",
      category: null,
      size: null,
      availability: "all",
    });
  });

  test("sees an active filter", () => {
    for (const input of [
      { q: "tutu" },
      { category: "TOP" },
      { size: "M" },
      { availability: "sold-out" },
    ]) {
      expect(hasActiveFilters(parseCatalogueFilters(input))).toBe(true);
    }
  });
});

describe("groupCatalogueSizes", () => {
  const models = [
    model({
      id: "ages",
      variants: [
        variant({ label: "10 ans", sizeType: "AGE" }),
        variant({ label: "7 ans", sizeType: "AGE" }),
      ],
    }),
    model({
      id: "letters",
      variants: [
        variant({ label: "XL", sizeType: "LETTER" }),
        variant({ label: "S", sizeType: "LETTER" }),
        variant({ label: "M", sizeType: "LETTER" }),
        variant({ label: "XS", sizeType: "LETTER" }),
      ],
    }),
    model({
      id: "numbers",
      variants: [
        variant({ label: "36", sizeType: "NUMBER" }),
        variant({ label: "34", sizeType: "NUMBER" }),
      ],
    }),
    model({
      id: "colours",
      variants: [variant({ label: "Orange", sizeType: "COLOR" })],
    }),
  ];

  test("groups by type and orders each group sensibly", () => {
    expect(groupCatalogueSizes(models)).toEqual([
      { sizeType: "AGE", labels: ["7 ans", "10 ans"] },
      { sizeType: "LETTER", labels: ["XS", "S", "M", "XL"] },
      { sizeType: "NUMBER", labels: ["34", "36"] },
      { sizeType: "COLOR", labels: ["Orange"] },
    ]);
  });

  test("shows a label once, under the first type, whatever its case", () => {
    expect(
      groupCatalogueSizes([
        model({
          id: "one",
          variants: [
            variant({ label: "S", sizeType: "LETTER" }),
            variant({ label: "s", sizeType: "AGE" }),
          ],
        }),
      ]),
    ).toEqual([{ sizeType: "AGE", labels: ["s"] }]);
  });

  test("puts an unknown letter after the known ones", () => {
    expect(
      groupCatalogueSizes([
        model({
          id: "one",
          variants: [
            variant({ label: "Taille enfant", sizeType: "LETTER" }),
            variant({ label: "M", sizeType: "LETTER" }),
          ],
        }),
      ]),
    ).toEqual([{ sizeType: "LETTER", labels: ["M", "Taille enfant"] }]);
  });

  test("leaves out archived sizes, which the reader never returns", () => {
    expect(groupCatalogueSizes([model({ variants: [] })])).toEqual([]);
  });
});

describe("resolveCatalogueSize", () => {
  const sizes = [
    { sizeType: "LETTER" as const, labels: ["S", "M", "XL"] },
    { sizeType: "AGE" as const, labels: ["7 ans"] },
  ];

  test("uses the catalogue's own spelling, and keeps no size as no size", () => {
    expect(resolveCatalogueSize(sizes, "m")).toBe("M");
    expect(resolveCatalogueSize(sizes, "7 ANS")).toBe("7 ans");
    expect(resolveCatalogueSize(sizes, null)).toBeNull();
  });

  test("ignores a size that no model offers", () => {
    expect(resolveCatalogueSize(sizes, "XXL")).toBeNull();
    expect(resolveCatalogueSize([], "M")).toBeNull();
  });
});

describe("listCatalogueModels", () => {
  const models = [
    model({
      id: "ete",
      name: "Tutus d’été",
      category: "BOTTOM",
      variants: [
        variant({ label: "7 ans", availableQty: 2, totalQty: 5 }),
        variant({
          label: "TU",
          sizeType: "ONE_SIZE",
          availableQty: 0,
          totalQty: 1,
        }),
      ],
    }),
    model({
      id: "hiver",
      name: "Tutus d’hiver",
      category: "TOP",
      variants: [variant({ label: "7 ans", availableQty: 0, totalQty: 2 })],
    }),
    model({
      id: "robes",
      name: "Robes étoilées",
      category: "DRESS_JUMPSUIT",
      variants: [
        variant({
          label: "M",
          sizeType: "LETTER",
          availableQty: 3,
          totalQty: 4,
        }),
      ],
    }),
  ];

  test("returns every model, with its total availability", () => {
    expect(
      listCatalogueModels(models, noFilters).map(
        ({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut }),
      ),
    ).toEqual([
      { id: "ete", availableQty: 2, soldOut: false },
      { id: "hiver", availableQty: 0, soldOut: true },
      { id: "robes", availableQty: 3, soldOut: false },
    ]);
  });

  test("searches by name, ignoring case and accents", () => {
    const filters = parseCatalogueFilters({ q: "TUTUS D'ETE" });
    expect(listCatalogueModels(models, filters).map(({ id }) => id)).toEqual([
      "ete",
    ]);
  });

  test("filters by category", () => {
    const filters = parseCatalogueFilters({ category: "TOP" });
    expect(listCatalogueModels(models, filters).map(({ id }) => id)).toEqual([
      "hiver",
    ]);
  });

  test("with a size, lists only its models, with that size's availability", () => {
    const filters = parseCatalogueFilters({ size: "7 ans" });
    expect(
      listCatalogueModels(models, filters).map(
        ({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut }),
      ),
    ).toEqual([
      { id: "ete", availableQty: 2, soldOut: false },
      { id: "hiver", availableQty: 0, soldOut: true },
    ]);
  });

  test("a model sold out in the selected size is sold out, even if another size is free", () => {
    const filters = parseCatalogueFilters({ size: "TU" });
    expect(
      listCatalogueModels(models, filters).map(
        ({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut }),
      ),
    ).toEqual([{ id: "ete", availableQty: 0, soldOut: true }]);
  });

  test("combines a search, a category and an availability", () => {
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ q: "tutus", availability: "available" }),
      ).map(({ id }) => id),
    ).toEqual(["ete"]);
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ category: "TOP", availability: "available" }),
      ),
    ).toEqual([]);
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ availability: "sold-out" }),
      ).map(({ id }) => id),
    ).toEqual(["hiver"]);
  });

  test("an unknown size lists nothing", () => {
    expect(
      listCatalogueModels(models, parseCatalogueFilters({ size: "XXL" })),
    ).toEqual([]);
  });

  test("a model without active sizes is not sold out", () => {
    const noSizes = [model({ id: "neuf", name: "Costume neuf" })];

    expect(
      listCatalogueModels(noSizes, noFilters).map(
        ({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut }),
      ),
    ).toEqual([{ id: "neuf", availableQty: 0, soldOut: false }]);
    expect(
      listCatalogueModels(
        noSizes,
        parseCatalogueFilters({ availability: "sold-out" }),
      ),
    ).toEqual([]);
    expect(
      listCatalogueModels(
        noSizes,
        parseCatalogueFilters({ availability: "available" }),
      ),
    ).toEqual([]);
  });
});
