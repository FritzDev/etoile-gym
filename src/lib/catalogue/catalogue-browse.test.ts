import { describe, expect, test } from "vitest";
import {
  groupCatalogueSizes,
  parseCatalogueFilters,
  resolveCatalogueColor,
  resolveCatalogueSize,
} from "@/lib/catalogue/catalogue-browse";
import { type ColourOption, startingColours } from "@/lib/catalogue/colors";
import {
  activeFilterCount,
  hasActiveFilters,
} from "@/lib/catalogue/filter-state";

function starting(key: string) {
  const found = startingColours.find((row) => row.key === key);
  if (!found) {
    throw new Error(`the starting colour ${key} is missing`);
  }
  return found;
}

const colourId = (key: string) => starting(key).id;
const colour = (key: string): ColourOption => {
  const { key: _key, ...option } = starting(key);
  return option;
};

describe("parseCatalogueFilters", () => {
  test("fills the defaults", () => {
    const filters = parseCatalogueFilters({});

    expect(filters).toEqual({
      search: "",
      category: null,
      size: null,
      color: null,
      availability: "all",
    });
    expect(hasActiveFilters(filters)).toBe(false);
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

  test("counts the filters the sheet holds, without the search", () => {
    expect(activeFilterCount(parseCatalogueFilters({}))).toBe(0);
    expect(activeFilterCount(parseCatalogueFilters({ q: "tutu" }))).toBe(0);
    expect(
      activeFilterCount(
        parseCatalogueFilters({
          category: "TOP",
          size: "M",
          color: colourId("RED"),
          availability: "available",
        }),
      ),
    ).toBe(4);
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

describe("resolveCatalogueColor", () => {
  const offered = [colour("RED"), colour("NAVY")];

  test("uses an offered colour, and ignores an unknown one", () => {
    expect(resolveCatalogueColor(offered, colourId("NAVY"))?.name).toBe(
      "Bleu marine",
    );
    expect(resolveCatalogueColor(offered, colourId("GREEN"))).toBeNull();
    expect(resolveCatalogueColor(offered, null)).toBeNull();
  });
});
