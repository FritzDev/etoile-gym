// Shared cursor pagination for every list (docs/DECISIONS.md, 044).
//
// A list orders by columns that do not change under a row (a name, a date),
// then by its id, which is unique: a row inserted while someone scrolls neither
// repeats an earlier row nor hides one that should follow. A read asks for one
// row more than a page shows, so the extra row says whether another page exists
// without counting the list.
//
// The cursor is opaque and travels in the address with the number of loaded
// pages: a browser reload, or a route the client cache dropped, can rebuild the
// same list without starting from the top.

// The size of every list's page. A list that needs another size passes one to
// `takePage`; the address may ask for at most `largestPageNumber` pages.
export const defaultPageSize = 20;
export const largestPageNumber = 20;

export type CursorValue = string | number | Date;

// The kind of value a list's key holds, in order. A caller passes the kinds it
// orders by, so a cursor made for another list (or hand-edited) is refused
// instead of reaching the database as a bad date or a NaN.
export type CursorValueType = "string" | "number" | "date";

// The last row of a page: its ordered values, then its unique id.
export type PageCursor = {
  key: CursorValue[];
  id: string;
};

type StoredValue = {
  type: "string" | "number" | "date";
  value: string | number;
};
type StoredCursor = { key: StoredValue[]; id: string };

function storeValue(value: CursorValue): StoredValue {
  if (value instanceof Date) {
    return { type: "date", value: value.toISOString() };
  }
  return { type: typeof value === "number" ? "number" : "string", value };
}

function isStoredValue(value: unknown): value is StoredValue {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    (candidate.type === "string" ||
      candidate.type === "number" ||
      candidate.type === "date") &&
    (typeof candidate.value === "string" || typeof candidate.value === "number")
  );
}

function isStoredCursor(value: unknown): value is StoredCursor {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate.key) &&
    candidate.key.every(isStoredValue) &&
    typeof candidate.id === "string" &&
    candidate.id !== ""
  );
}

function readValue(value: StoredValue): CursorValue {
  if (value.type === "date" && typeof value.value === "string") {
    const date = new Date(value.value);
    if (!Number.isNaN(date.getTime())) {
      return date;
    }
  }
  if (value.type === "number" && typeof value.value === "number") {
    return value.value;
  }
  return String(value.value);
}

// Base64url so the cursor can sit in the address without escaping.
export function encodePageCursor(cursor: PageCursor): string {
  const stored: StoredCursor = {
    key: cursor.key.map(storeValue),
    id: cursor.id,
  };
  return Buffer.from(JSON.stringify(stored), "utf8").toString("base64url");
}

function matchesType(stored: StoredValue, type: CursorValueType) {
  if (type === "date") {
    return (
      stored.type === "date" &&
      !Number.isNaN(new Date(String(stored.value)).getTime())
    );
  }
  return stored.type === type && typeof stored.value === type;
}

// A cursor that was hand-edited, or that belongs to another list's order, is
// ignored: the caller then reads the first page instead of an arbitrary slice.
// `keyTypes` names the kinds the caller's order uses, so a cursor whose values
// have another kind is refused before it can reach the database.
export function decodePageCursor(
  raw: string | null | undefined,
  keyCount: number,
  keyTypes?: readonly CursorValueType[],
): PageCursor | null {
  if (raw === null || raw === undefined || raw === "" || raw.length > 2048) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (!isStoredCursor(parsed) || parsed.key.length !== keyCount) {
      return null;
    }
    if (keyTypes !== undefined) {
      if (
        keyTypes.length !== parsed.key.length ||
        parsed.key.some(
          (stored, index) => !matchesType(stored, keyTypes[index]),
        )
      ) {
        return null;
      }
    }
    return { key: parsed.key.map(readValue), id: parsed.id };
  } catch {
    return null;
  }
}

// How many rows the address asks to have loaded. A missing or invalid value
// opens the first page; a page number above the bound is cut to the bound, so
// a shared address cannot ask for hundreds of reads.
export function parsePageNumber(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || !/^\d+$/.test(raw)) {
    return 1;
  }
  const number = Number(raw);
  if (number < 1) {
    return 1;
  }
  return Math.min(number, largestPageNumber);
}

// What the database read asks for: one more row than the page shows.
export function readLimit(pageSize: number = defaultPageSize) {
  return pageSize + 1;
}

// A search term from the address. Kept short, and never blank: a blank search
// is no filter.
export function parseListSearch(
  value: string | string[] | undefined,
  maxLength = 100,
) {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").trim().slice(0, maxLength);
}

export function firstListValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export type PageSlice<T extends { id: string }> = {
  items: T[];
  // Null when this page is the last one.
  nextCursor: string | null;
};

// Turns the rows of a `take + 1` read into a page. The cursor names the last
// row shown, not the extra one: the next read starts after it.
export function takePage<T extends { id: string }>(
  rows: readonly T[],
  pageSize: number,
  keyOf: (row: T) => CursorValue[],
): PageSlice<T> {
  const items = rows.slice(0, pageSize);
  const last = items.at(-1);
  const hasMore = rows.length > pageSize;
  return {
    items,
    nextCursor:
      hasMore && last
        ? encodePageCursor({ key: keyOf(last), id: last.id })
        : null,
  };
}

export type PageBatch<T extends { id: string }> = PageSlice<T> & {
  // The number of pages this read brought, so an address never claims more.
  pages: number;
};

// A page and the ones the address says are already loaded, read in one query
// (docs/DECISIONS.md, 044). The cursor names the last row shown, so the next
// read starts after it, exactly as one page at a time would.
export function takePageBatch<T extends { id: string }>(
  rows: readonly T[],
  pageSize: number,
  pageCount: number,
  keyOf: (row: T) => CursorValue[],
): PageBatch<T> {
  const take = pageSize * pageCount;
  const items = rows.slice(0, take);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > take && last
        ? encodePageCursor({ key: keyOf(last), id: last.id })
        : null,
    pages: Math.max(1, Math.ceil(items.length / pageSize)),
  };
}
