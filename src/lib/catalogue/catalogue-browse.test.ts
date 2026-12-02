import { describe, expect, test } from "vitest";
import {
  type CatalogueModel,
  type CatalogueVariant,
  catalogueColors,
  groupCatalogueSizes,
  hasActiveFilters,
  listCatalogueModels,
  matchesSearch,
  normalizeForSearch,
  parseCatalogueFilters,
  resolveCatalogueColor,
  resolveCatalogueSize,
} from "@/lib/catalogue/catalogue-browse";
import { type ColourRef, startingColours } from "@/lib/catalogue/colors";
import { variantLabel } from "@/lib/catalogue/sizes";

function starting(key: string) {
  const found = startingColours.find((row) => row.key === key);
  if (!found) {
    throw new Error(`the starting colour ${key} is missing`);
  }
  return found;
}

const colourId = (key: string) => starting(key).id;
const colour = (key: string): ColourRef => ({ ...starting(key), active: true });
const colours = (...keys: string[]) => keys.map(colour);

const baseVariant: CatalogueVariant = {
  id: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
  sizeValue: "7",
  sizeType: "AGE",
  label: "7 ans",
  sortOrder: 0,
  colors: [],
  totalQty: 3,
  availableQty: 3,
  outQty: 0,
};

function variant(overrides: Partial<CatalogueVariant>): CatalogueVariant {
  const merged = { ...baseVariant, ...overrides };
  return {
    ...merged,
    label: variantLabel({
      sizeType: merged.sizeType,
      sizeValue: merged.sizeValue,
      colours: merged.colors,
    }),
  };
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
      color: null,
      availability: "all",
    });
    expect(hasActiveFilters(noFilters)).toBe(false);
  });

  test("takes the first value and the stored size value", () => {
    expect(
      parseCatalogueFilters({
        q: ["  Tutus\u200B ", "ignored"],
        category: ["TOP", "BOTTOM"],
        size: " 7 ",
        color: [colourId("RED"), colourId("BLUE")],
        availability: "available",
      }),
    ).toEqual({
      search: "Tutus",
      category: "TOP",
      size: "7",
      color: colourId("RED"),
      availability: "available",
    });
  });

  test("ignores an unknown category, size, colour or availability", () => {
    expect(
      parseCatalogueFilters({
        category: "SHOES",
        size: "",
        color: "not-a-colour-id",
        availability: "maybe",
      }),
    ).toEqual({
      search: "",
      category: null,
      size: null,
      color: null,
      availability: "all",
    });
  });

  test("sees an active filter", () => {
    for (const input of [
      { q: "tutu" },
      { category: "TOP" },
      { size: "M" },
      { color: colourId("RED") },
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
        variant({ sizeValue: "10", sizeType: "AGE" }),
        variant({ sizeValue: "7", sizeType: "AGE" }),
      ],
    }),
    model({
      id: "letters",
      variants: [
        variant({ sizeValue: "XL", sizeType: "LETTER" }),
        variant({ sizeValue: "S", sizeType: "LETTER" }),
        variant({ sizeValue: "M", sizeType: "LETTER" }),
        variant({ sizeValue: "XS", sizeType: "LETTER" }),
      ],
    }),
    model({
      id: "numbers",
      variants: [
        variant({ sizeValue: "36", sizeType: "NUMBER" }),
        variant({ sizeValue: "34", sizeType: "NUMBER" }),
      ],
    }),
    model({
      id: "colours",
      variants: [
        variant({
          sizeValue: null,
          sizeType: "COLOR",
          colors: colours("ORANGE"),
        }),
      ],
    }),
  ];

  test("groups by type and orders each group by the list's order", () => {
    expect(groupCatalogueSizes(models)).toEqual([
      {
        sizeType: "AGE",
        sizes: [
          { value: "7", label: "7 ans" },
          { value: "10", label: "10 ans" },
        ],
      },
      {
        sizeType: "LETTER",
        sizes: [
          { value: "XS", label: "XS" },
          { value: "S", label: "S" },
          { value: "M", label: "M" },
          { value: "XL", label: "XL" },
        ],
      },
      {
        sizeType: "NUMBER",
        sizes: [
          { value: "34", label: "34" },
          { value: "36", label: "36" },
        ],
      },
    ]);
  });

  test("leaves a colour variant out: the colour filter offers it", () => {
    expect(
      groupCatalogueSizes([
        model({
          id: "one",
          variants: [
            variant({
              sizeValue: null,
              sizeType: "COLOR",
              colors: colours("ORANGE"),
            }),
            variant({ sizeValue: "7", sizeType: "AGE" }),
          ],
        }),
      ]),
    ).toEqual([{ sizeType: "AGE", sizes: [{ value: "7", label: "7 ans" }] }]);
  });

  test("shows a stored value once, however many models use it", () => {
    expect(
      groupCatalogueSizes([
        model({
          id: "one",
          variants: [variant({ sizeValue: "7", sizeType: "AGE" })],
        }),
        model({
          id: "two",
          variants: [variant({ sizeValue: "7", sizeType: "AGE" })],
        }),
      ]),
    ).toEqual([{ sizeType: "AGE", sizes: [{ value: "7", label: "7 ans" }] }]);
  });

  test("leaves out archived sizes, which the reader never returns", () => {
    expect(groupCatalogueSizes([model({ variants: [] })])).toEqual([]);
  });
});

describe("resolveCatalogueSize", () => {
  const sizes = [
    {
      sizeType: "LETTER" as const,
      sizes: [
        { value: "S", label: "S" },
        { value: "M", label: "M" },
        { value: "XL", label: "XL" },
      ],
    },
    {
      sizeType: "AGE" as const,
      sizes: [{ value: "7", label: "7 ans" }],
    },
  ];

  test("uses the catalogue's own value, and keeps no size as no size", () => {
    expect(resolveCatalogueSize(sizes, "m")).toEqual({
      sizeType: "LETTER",
      value: "M",
      label: "M",
    });
    expect(resolveCatalogueSize(sizes, "7")).toEqual({
      sizeType: "AGE",
      value: "7",
      label: "7 ans",
    });
    expect(resolveCatalogueSize(sizes, null)).toBeNull();
  });

  test("ignores a size that no model offers", () => {
    expect(resolveCatalogueSize(sizes, "XXL")).toBeNull();
    expect(resolveCatalogueSize([], "M")).toBeNull();
  });
});

describe("the colour filter's options", () => {
  const models = [
    model({
      id: "one",
      variants: [
        variant({
          sizeValue: null,
          sizeType: "COLOR",
          colors: colours("NAVY", "RED"),
        }),
        variant({
          sizeValue: "M",
          sizeType: "LETTER",
          colors: colours("BLUE"),
        }),
      ],
    }),
    model({
      id: "two",
      variants: [
        variant({ sizeValue: "S", sizeType: "LETTER", colors: colours("RED") }),
      ],
    }),
    model({ id: "none", variants: [] }),
  ];

  test("offers the active colours of the active variants, in the list's order", () => {
    expect(catalogueColors(models).map(({ name }) => name)).toEqual([
      "Rouge",
      "Bleu",
      "Bleu marine",
    ]);
    expect(catalogueColors([])).toEqual([]);
  });

  test("leaves a deactivated colour out of the options", () => {
    const inactive = [
      model({
        id: "one",
        variants: [
          variant({
            sizeValue: null,
            sizeType: "COLOR",
            colors: [{ ...colour("RED"), active: false }],
          }),
        ],
      }),
    ];

    expect(catalogueColors(inactive)).toEqual([]);
  });

  test("uses an offered colour, and ignores an unknown or unused one", () => {
    const offered = catalogueColors(models);
    expect(resolveCatalogueColor(offered, colourId("NAVY"))?.name).toBe(
      "Bleu marine",
    );
    expect(resolveCatalogueColor(offered, colourId("GREEN"))).toBeNull();
    expect(resolveCatalogueColor(offered, null)).toBeNull();
  });
});

describe("listCatalogueModels", () => {
  const models = [
    model({
      id: "ete",
      name: "Tutus d’été",
      category: "BOTTOM",
      variants: [
        variant({
          sizeValue: "7",
          colors: colours("RED"),
          availableQty: 2,
          totalQty: 5,
        }),
        variant({
          sizeValue: "ADULT",
          sizeType: "ONE_SIZE",
          colors: colours("WHITE"),
          availableQty: 0,
          totalQty: 1,
        }),
      ],
    }),
    model({
      id: "hiver",
      name: "Tutus d’hiver",
      category: "TOP",
      variants: [
        variant({
          sizeValue: "7",
          colors: colours("RED"),
          availableQty: 0,
          totalQty: 2,
        }),
      ],
    }),
    model({
      id: "robes",
      name: "Robes étoilées",
      category: "DRESS_JUMPSUIT",
      variants: [
        variant({
          sizeValue: "M",
          sizeType: "LETTER",
          colors: colours("BLUE"),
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
    const filters = parseCatalogueFilters({ size: "7" });
    expect(
      listCatalogueModels(models, filters).map(
        ({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut }),
      ),
    ).toEqual([
      { id: "ete", availableQty: 2, soldOut: false },
      { id: "hiver", availableQty: 0, soldOut: true },
    ]);
  });

  test("a size lists no colour variant, which has no value", () => {
    const withColour = [
      ...models,
      model({
        id: "couleurs",
        name: "Tutus colorés",
        variants: [
          variant({
            sizeValue: null,
            sizeType: "COLOR",
            colors: colours("RED"),
            availableQty: 4,
            totalQty: 4,
          }),
        ],
      }),
    ];

    // The size select does not offer a colour variant, so filtering on a size
    // must not list its model nor count its stock.
    expect(
      listCatalogueModels(withColour, parseCatalogueFilters({ size: "7" })).map(
        ({ id, availableQty }) => ({ id, availableQty }),
      ),
    ).toEqual([
      { id: "ete", availableQty: 2 },
      { id: "hiver", availableQty: 0 },
    ]);
  });

  test("a model sold out in the selected size is sold out, even if another size is free", () => {
    const filters = parseCatalogueFilters({ size: "ADULT" });
    expect(
      listCatalogueModels(models, filters).map(
        ({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut }),
      ),
    ).toEqual([{ id: "ete", availableQty: 0, soldOut: true }]);
  });

  test("with a colour, lists its models with only its variants' availability", () => {
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ color: colourId("RED") }),
      ).map(({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut })),
    ).toEqual([
      { id: "ete", availableQty: 2, soldOut: false },
      { id: "hiver", availableQty: 0, soldOut: true },
    ]);
    // The one-size variant is white and free, but only the white variants count.
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ color: colourId("WHITE") }),
      ).map(({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut })),
    ).toEqual([{ id: "ete", availableQty: 0, soldOut: true }]);
  });

  test("with a size and a colour, one variant must match both", () => {
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ size: "7", color: colourId("RED") }),
      ).map(({ id, availableQty, soldOut }) => ({ id, availableQty, soldOut })),
    ).toEqual([
      { id: "ete", availableQty: 2, soldOut: false },
      { id: "hiver", availableQty: 0, soldOut: true },
    ]);
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ size: "7", color: colourId("BLUE") }),
      ),
    ).toEqual([]);
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ size: "M", color: colourId("RED") }),
      ),
    ).toEqual([]);
  });

  test("a colour combines with the other filters, sold out included", () => {
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({
          color: colourId("RED"),
          availability: "available",
        }),
      ).map(({ id }) => id),
    ).toEqual(["ete"]);
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({
          color: colourId("RED"),
          availability: "sold-out",
        }),
      ).map(({ id }) => id),
    ).toEqual(["hiver"]);
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ color: colourId("BLUE"), category: "TOP" }),
      ),
    ).toEqual([]);
    expect(
      listCatalogueModels(
        models,
        parseCatalogueFilters({ color: colourId("BLUE"), q: "etoilees" }),
      ).map(({ id }) => id),
    ).toEqual(["robes"]);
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
