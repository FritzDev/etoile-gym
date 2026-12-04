import { describe, expect, test } from "vitest";
import {
  decodePageCursor,
  defaultPageSize,
  encodePageCursor,
  largestPageNumber,
  parseListSearch,
  parsePageNumber,
  readLimit,
  takePage,
  takePageBatch,
} from "@/lib/core/pagination";

describe("parsePageNumber", () => {
  test.each([
    [undefined, 1],
    ["", 1],
    ["0", 1],
    ["1", 1],
    ["3", 3],
    ["-2", 1],
    ["2.5", 1],
    ["abc", 1],
  ])("turns %j into %i", (value, expected) => {
    expect(parsePageNumber(value)).toBe(expected);
  });

  test("takes the first value of a repeated address parameter", () => {
    expect(parsePageNumber(["2", "9"])).toBe(2);
  });

  test("cuts a page count above the bound", () => {
    expect(parsePageNumber(String(largestPageNumber + 10))).toBe(
      largestPageNumber,
    );
  });
});

describe("the cursor", () => {
  test("survives its round trip, dates included", () => {
    const at = new Date("2026-12-02T10:00:00.000Z");
    const cursor = { key: ["Tutus d’été", 3, at], id: "model-1" };

    const raw = encodePageCursor(cursor);
    const decoded = decodePageCursor(raw, 3);

    expect(decoded).toEqual(cursor);
    expect(raw).not.toContain(" ");
    expect(raw).not.toContain("/");
  });

  test("is ignored when it is empty, hand-edited or made for another order", () => {
    const raw = encodePageCursor({ key: ["a"], id: "one" });

    expect(decodePageCursor(undefined, 1)).toBeNull();
    expect(decodePageCursor("", 1)).toBeNull();
    expect(decodePageCursor("not base64 json", 1)).toBeNull();
    expect(
      decodePageCursor(Buffer.from("{}", "utf8").toString("base64url"), 1),
    ).toBeNull();
    expect(
      decodePageCursor(
        Buffer.from(JSON.stringify({ key: [], id: "one" }), "utf8").toString(
          "base64url",
        ),
        1,
      ),
    ).toBeNull();
    expect(decodePageCursor(raw, 2)).toBeNull();
    expect(decodePageCursor("x".repeat(2049), 1)).toBeNull();
  });

  test("refuses a stored value of an unknown kind", () => {
    const raw = Buffer.from(
      JSON.stringify({ key: [{ type: "object", value: "x" }], id: "one" }),
      "utf8",
    ).toString("base64url");

    expect(decodePageCursor(raw, 1)).toBeNull();
  });

  test("refuses a value whose kind is not the one the order uses", () => {
    const raw = Buffer.from(
      JSON.stringify({ key: [{ type: "string", value: "x" }], id: "one" }),
      "utf8",
    ).toString("base64url");

    expect(decodePageCursor(raw, 1, ["date"])).toBeNull();
    expect(decodePageCursor(raw, 1, ["string"])).toEqual({
      key: ["x"],
      id: "one",
    });

    const number = Buffer.from(
      JSON.stringify({ key: [{ type: "string", value: "7" }], id: "one" }),
      "utf8",
    ).toString("base64url");
    expect(decodePageCursor(number, 1, ["number"])).toBeNull();
  });

  test("refuses a date that does not parse when the order needs a date", () => {
    const raw = Buffer.from(
      JSON.stringify({
        key: [{ type: "date", value: "not a date" }],
        id: "one",
      }),
      "utf8",
    ).toString("base64url");

    expect(decodePageCursor(raw, 1, ["date"])).toBeNull();
    expect(decodePageCursor(raw, 1)).toEqual({
      key: ["not a date"],
      id: "one",
    });
  });

  test("keeps a number and reads an invalid date as its stored text", () => {
    const raw = Buffer.from(
      JSON.stringify({
        key: [
          { type: "number", value: 7 },
          { type: "date", value: "not a date" },
        ],
        id: "one",
      }),
      "utf8",
    ).toString("base64url");

    expect(decodePageCursor(raw, 2)).toEqual({
      key: [7, "not a date"],
      id: "one",
    });
  });
});

describe("parseListSearch", () => {
  test("trims, takes the first value and limits the length", () => {
    expect(parseListSearch(undefined)).toBe("");
    expect(parseListSearch(["  Étoile  ", "other"])).toBe("Étoile");
    expect(parseListSearch("x".repeat(150))).toHaveLength(100);
  });
});

describe("takePageBatch", () => {
  const row = (id: string, name: string) => ({ id, name });
  const keyOf = (found: { name: string }) => [found.name];

  test("reads the loaded pages, then names the next page", () => {
    const rows = Array.from({ length: 6 }, (_, index) =>
      row(String(index), `name-${index}`),
    );

    const page = takePageBatch(rows, 2, 2, keyOf);

    expect(page.items).toHaveLength(4);
    expect(page.pages).toBe(2);
    expect(decodePageCursor(page.nextCursor, 1)).toEqual({
      key: ["name-3"],
      id: "3",
    });
  });

  test("has no next page when the loaded pages reach the end", () => {
    const rows = [row("1", "a"), row("2", "b")];

    expect(takePageBatch(rows, 2, 3, keyOf)).toMatchObject({
      nextCursor: null,
      pages: 1,
    });
  });
});

describe("takePage", () => {
  const row = (id: string, name: string) => ({ id, name });
  const keyOf = (found: { name: string }) => [found.name];

  test("asks for one more row and has no next cursor when none came", () => {
    const rows = [row("1", "a"), row("2", "b")];

    expect(readLimit(2)).toBe(3);
    expect(takePage(rows, 2, keyOf)).toEqual({ items: rows, nextCursor: null });
  });

  test("hides the extra row and starts the next page after the last one shown", () => {
    const rows = [row("1", "a"), row("2", "b"), row("3", "c")];

    const page = takePage(rows, 2, keyOf);

    expect(page.items.map(({ id }) => id)).toEqual(["1", "2"]);
    expect(decodePageCursor(page.nextCursor, 1)).toEqual({
      key: ["b"],
      id: "2",
    });
  });

  test("uses the default page size", () => {
    const rows = Array.from({ length: defaultPageSize + 1 }, (_, index) =>
      row(String(index), `name-${index}`),
    );

    const page = takePage(rows, defaultPageSize, keyOf);

    expect(page.items).toHaveLength(defaultPageSize);
    expect(page.nextCursor).not.toBeNull();
  });
});
