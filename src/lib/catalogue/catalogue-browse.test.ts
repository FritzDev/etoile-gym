import { describe, expect, test } from "vitest";
import {
  groupCatalogueSizes,
  parseCatalogueFilters,
  resolveCatalogueCategory,
  resolveCatalogueColors,
  resolveCatalogueSizes,
} from "@/lib/catalogue/catalogue-browse";
import {
  type CategoryOption,
  startingCategories,
} from "@/lib/catalogue/categories";
import { type ColourOption, startingColours } from "@/lib/catalogue/colors";
import {
  activeFilterCount,
  hasActiveFilters,
  toggleFilterValue,
} from "@/lib/catalogue/filter-state";

function starting(key: string) {
  const found = startingColours.find((row) => row.key === key);
  if (!found) {
    throw new Error(`the starting colour ${key} is missing`);
  }
  return found;
}

function startingCategory(key: string) {
  const found = startingCategories.find((row) => row.key === key);
  if (!found) {
    throw new Error(`the starting category ${key} is missing`);
  }
  return found;
}

const colourId = (key: string) => starting(key).id;
const categoryId = (key: string) => startingCategory(key).id;
const colour = (key: string): ColourOption => {
  const { key: _key, ...option } = starting(key);
  return option;
};
const category = (key: string): CategoryOption => {
  const { key: _key, ...option } = startingCategory(key);
  return option;
};

describe("parseCatalogueFilters", () => {
  test("fills the defaults", () => {
    const filters = parseCatalogueFilters({});

    expect(filters).toEqual({
      search: "",
      category: null,
      sizes: [],
      colors: [],
    });
    expect(hasActiveFilters(filters)).toBe(false);
  });

  test("takes the first search and category, and every size and colour", () => {
    expect(
      parseCatalogueFilters({
        q: ["  Tutus\u200B ", "ignored"],
        category: [categoryId("TOP"), categoryId("BOTTOM")],
        size: " 7 ",
        color: [colourId("RED"), colourId("BLUE")],
      }),
    ).toEqual({
      search: "Tutus",
      category: categoryId("TOP"),
      sizes: ["7"],
      colors: [colourId("RED"), colourId("BLUE")],
    });
  });

  test("drops repeated, empty and invalid values one by one", () => {
    const filters = parseCatalogueFilters({
      size: ["8", "", "10", " 8 "],
      color: [colourId("RED"), "not-a-colour-id", colourId("RED")],
    });

    expect(filters.sizes).toEqual(["8", "10"]);
    expect(filters.colors).toEqual([colourId("RED")]);
  });

  test("counts several sizes as one filter, and several colours as one", () => {
    expect(
      activeFilterCount(
        parseCatalogueFilters({
          size: ["8", "10", "12"],
          color: [colourId("RED"), colourId("PINK")],
        }),
      ),
    ).toBe(2);
  });

  test("ignores an unknown category, size or colour, and an old availability value", () => {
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
      sizes: [],
      colors: [],
    });
    // An old address still carries `availability`: it is ignored without an
    // error, and never activates a filter (docs/DECISIONS.md, 069).
    expect(parseCatalogueFilters({ availability: "sold-out" })).toEqual(
      parseCatalogueFilters({}),
    );
    expect(
      hasActiveFilters(parseCatalogueFilters({ availability: "sold-out" })),
    ).toBe(false);
  });

  test("counts the filters the sheet holds, without the search", () => {
    expect(activeFilterCount(parseCatalogueFilters({}))).toBe(0);
    expect(activeFilterCount(parseCatalogueFilters({ q: "tutu" }))).toBe(0);
    expect(
      activeFilterCount(
        parseCatalogueFilters({
          category: categoryId("TOP"),
          size: "M",
          color: colourId("RED"),
        }),
      ),
    ).toBe(3);
  });

  test("sees an active filter", () => {
    for (const input of [
      { q: "tutu" },
      { category: categoryId("TOP") },
      { size: "M" },
      { color: colourId("RED") },
    ]) {
      expect(hasActiveFilters(parseCatalogueFilters(input))).toBe(true);
    }
  });

  test("ignores an old category value, and keeps an id", () => {
    // A shared link may still carry the old enum value (`?category=TOP`): the
    // list still opens, unfiltered (docs/DECISIONS.md, 067).
    expect(parseCatalogueFilters({ category: "TOP" }).category).toBeNull();
    expect(
      parseCatalogueFilters({ category: categoryId("TOP") }).category,
    ).toBe(categoryId("TOP"));
  });
});

describe("groupCatalogueSizes", () => {
  test("groups by type and orders each group by the list's order", () => {
    expect(
      groupCatalogueSizes([
        { sizeType: "LETTER", sizeValue: "XL" },
        { sizeType: "AGE", sizeValue: "10" },
        { sizeType: "NUMBER", sizeValue: "36" },
        { sizeType: "AGE", sizeValue: "7" },
        { sizeType: "LETTER", sizeValue: "S" },
        { sizeType: "NUMBER", sizeValue: "34" },
        { sizeType: "LETTER", sizeValue: "M" },
        { sizeType: "LETTER", sizeValue: "XS" },
      ]),
    ).toEqual([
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

  test("shows a stored value once, however many rows use it", () => {
    expect(
      groupCatalogueSizes([
        { sizeType: "AGE", sizeValue: "7" },
        { sizeType: "AGE", sizeValue: "7" },
      ]),
    ).toEqual([{ sizeType: "AGE", sizes: [{ value: "7", label: "7 ans" }] }]);
  });
});

describe("resolveCatalogueSizes", () => {
  const sizes = [
    {
      sizeType: "AGE" as const,
      sizes: [
        { value: "7", label: "7 ans" },
        { value: "10", label: "10 ans" },
      ],
    },
    {
      sizeType: "LETTER" as const,
      sizes: [{ value: "M", label: "M" }],
    },
  ];
  const values = (requested: string[]) =>
    resolveCatalogueSizes(sizes, requested).map(({ value }) => value);

  test("uses the catalogue's own values, once each, in the filter's order", () => {
    expect(resolveCatalogueSizes(sizes, ["m", "M", "7"])).toEqual([
      { sizeType: "AGE", value: "7", label: "7 ans" },
      { sizeType: "LETTER", value: "M", label: "M" },
    ]);
    expect(values(["10", "7"])).toEqual(["7", "10"]);
    expect(values([])).toEqual([]);
  });

  test("ignores a size that no model offers, without dropping the others", () => {
    expect(values(["XXL", "10"])).toEqual(["10"]);
    expect(resolveCatalogueSizes([], ["M"])).toEqual([]);
  });
});

describe("resolveCatalogueColors", () => {
  const offered = [colour("RED"), colour("NAVY")];

  test("keeps the offered colours in their order, and ignores the others", () => {
    expect(
      resolveCatalogueColors(offered, [
        colourId("NAVY"),
        colourId("GREEN"),
        colourId("RED"),
      ]).map(({ id }) => id),
    ).toEqual([colourId("RED"), colourId("NAVY")]);
    expect(resolveCatalogueColors(offered, [])).toEqual([]);
  });
});

describe("toggleFilterValue", () => {
  const offered = ["8", "10", "12"];

  test("adds and removes one value, keeping the filter's order", () => {
    expect(toggleFilterValue(offered, ["12"], "8")).toEqual(["8", "12"]);
    expect(toggleFilterValue(offered, ["8", "12"], "8")).toEqual(["12"]);
    expect(toggleFilterValue(offered, ["12"], "12")).toEqual([]);
  });
});

describe("resolveCatalogueCategory", () => {
  const offered = [
    { ...category("BOTTOM"), active: true },
    { ...category("ACCESSORIES"), active: true },
  ];

  test("uses an offered category, and ignores an unknown one", () => {
    expect(
      resolveCatalogueCategory(offered, categoryId("ACCESSORIES"))?.name,
    ).toBe("Accessoires");
    expect(resolveCatalogueCategory(offered, categoryId("TOP"))).toBeNull();
    expect(resolveCatalogueCategory(offered, null)).toBeNull();
  });
});
