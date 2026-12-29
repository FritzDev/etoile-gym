import { describe, expect, test } from "vitest";
import {
  catalogueHref,
  catalogueQuery,
  safeCatalogueHref,
} from "@/app/portal/catalogue/catalogue-url";
import { parseCatalogueFilters } from "@/lib/catalogue/catalogue-browse";

describe("catalogueHref", () => {
  test("leaves out the defaults and the first page", () => {
    expect(catalogueHref({})).toBe("/portal/catalogue");
    expect(
      catalogueHref({
        q: "",
        category: "",
        size: [],
        color: [],
      }),
    ).toBe("/portal/catalogue");
  });

  test("keeps every filter, encoded", () => {
    const href = catalogueHref({
      q: "Tutus d’été",
      category: "TOP",
      size: ["7"],
      color: ["c0100000-0000-7000-8000-000000000008"],
    });

    expect(href).toBe(
      "/portal/catalogue?q=Tutus+d%E2%80%99%C3%A9t%C3%A9&category=TOP&size=7&color=c0100000-0000-7000-8000-000000000008",
    );
  });

  test("repeats the parameter of a filter with several values", () => {
    expect(catalogueHref({ size: ["8", "10"], color: ["a", "b"] })).toBe(
      "/portal/catalogue?size=8&size=10&color=a&color=b",
    );
  });

  test("adds the loaded page count only after the first page", () => {
    expect(catalogueHref({ q: "tutu" }, 1)).not.toContain("p=");
    expect(catalogueHref({ q: "tutu" }, 2)).toContain("p=2");
  });

  test("round-trips the filters the page reads back", () => {
    const filters = parseCatalogueFilters({
      q: "Tutus d’été",
      category: "TOP",
      size: ["8", "10"],
      color: [
        "c0100000-0000-7000-8000-000000000008",
        "c0100000-0000-7000-8000-000000000009",
      ],
    });

    const search = new URL(
      catalogueHref(catalogueQuery(filters)),
      "http://localhost",
    ).searchParams;
    const params = Object.fromEntries(
      [...search.keys()].map((key) => [key, search.getAll(key)]),
    );
    expect(parseCatalogueFilters(params)).toEqual(filters);
  });
});

describe("safeCatalogueHref", () => {
  test("keeps the catalogue's own address", () => {
    expect(safeCatalogueHref("/portal/catalogue")).toBe("/portal/catalogue");
    expect(safeCatalogueHref("/portal/catalogue?q=tutu&p=2")).toBe(
      "/portal/catalogue?q=tutu&p=2",
    );
    expect(safeCatalogueHref(["/portal/catalogue?q=tutu", "ignored"])).toBe(
      "/portal/catalogue?q=tutu",
    );
  });

  test.each([
    undefined,
    "",
    "//evil.example",
    "https://evil.example/portal/catalogue",
    "/portal/catalogue/abc",
    "/portal/manage/catalogue",
    "/portal",
  ])("falls back for %j", (value) => {
    expect(safeCatalogueHref(value)).toBe("/portal/catalogue");
  });
});
