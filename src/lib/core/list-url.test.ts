import { describe, expect, test } from "vitest";
import {
  itemHref,
  listHref,
  pageInSearch,
  safeListHref,
  siblingListHref,
} from "@/lib/core/list-url";

describe("listHref", () => {
  test("puts the filters in the address and leaves the first page out", () => {
    expect(listHref("/portal/manage/accounts", { q: "noa", role: null })).toBe(
      "/portal/manage/accounts?q=noa",
    );
    expect(listHref("/portal/manage/accounts", { q: "noa" }, 2, "p")).toBe(
      "/portal/manage/accounts?q=noa&p=2",
    );
    expect(listHref("/portal/manage/accounts")).toBe("/portal/manage/accounts");
  });
});

describe("siblingListHref", () => {
  const base = "/portal/manage/catalogue";

  test("keeps the other section's loaded pages", () => {
    expect(siblingListHref(base, { q: "tutu" }, 3, "p", "pa", 2)).toBe(
      `${base}?q=tutu&pa=2&p=3`,
    );
    expect(siblingListHref(base, {}, 2, "pa", "p", 3)).toBe(`${base}?p=3&pa=2`);
  });

  test("leaves out a sibling that is on its first page", () => {
    expect(siblingListHref(base, {}, 2, "p", "pa", 1)).toBe(`${base}?p=2`);
    expect(siblingListHref(base, {}, 1, "p", "pa", 1)).toBe(base);
  });
});

describe("pageInSearch", () => {
  test("reads the address, and falls back to the server's count", () => {
    expect(pageInSearch("?p=2&pa=3", "pa", 1)).toBe(3);
    expect(pageInSearch("?p=2", "pa", 1)).toBe(1);
    expect(pageInSearch("?pa=soon", "pa", 1)).toBe(1);
    expect(pageInSearch("?pa=0", "pa", 1)).toBe(1);
  });
});

describe("itemHref", () => {
  test("encodes the list address into the item link", () => {
    expect(
      itemHref(
        "/portal/manage/accounts",
        "one",
        "/portal/manage/accounts?q=a b",
      ),
    ).toBe(
      "/portal/manage/accounts/one?from=%2Fportal%2Fmanage%2Faccounts%3Fq%3Da%20b",
    );
  });
});

describe("safeListHref", () => {
  test("keeps only the list's own address", () => {
    const base = "/portal/manage/accounts";
    expect(safeListHref(`${base}?q=noa`, base)).toBe(`${base}?q=noa`);
    expect(safeListHref(base, base)).toBe(base);
    expect(safeListHref(undefined, base)).toBe(base);
    expect(safeListHref("/portal/manage/teams", base)).toBe(base);
    expect(safeListHref([`${base}?role=ADMIN`], base)).toBe(
      `${base}?role=ADMIN`,
    );
  });
});
