// Addresses of the paginated lists (docs/DECISIONS.md, 044 and 048). One
// module builds them, so the filter form, the next-page link and the address
// kept while scrolling cannot disagree.

export type ListQuery = Record<string, string | number | null | undefined>;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

// The filters in the address, then the number of loaded pages. The first page
// leaves the page parameter out.
export function listHref(
  base: string,
  query: ListQuery = {},
  page = 1,
  pageParam = "p",
) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== null && value !== undefined && value !== "") {
      params.set(name, String(value));
    }
  }
  if (page > 1) {
    params.set(pageParam, String(page));
  }
  const search = params.toString();
  return search === "" ? base : `${base}?${search}`;
}

// The address of one of two paginated lists on the same screen, such as the
// admin catalogue's active and archived sections: each writes its own page
// count and keeps the other's, so a reload or a back link restores both.
export function siblingListHref(
  base: string,
  query: ListQuery,
  page: number,
  pageParam: string,
  siblingParam: string,
  siblingPage: number,
) {
  return listHref(
    base,
    { ...query, [siblingParam]: siblingPage > 1 ? siblingPage : undefined },
    page,
    pageParam,
  );
}

// The page count an address holds for a list, or the value the server read when
// the address has none (or something that is not a page).
export function pageInSearch(search: string, param: string, fallback: number) {
  const value = Number(new URLSearchParams(search).get(param));
  return Number.isInteger(value) && value >= 1 ? value : fallback;
}

// The link to an item, carrying the list it came from so the item's own back
// link restores the filters and the loaded pages.
export function itemHref(base: string, id: string, from: string) {
  return `${base}/${id}?from=${encodeURIComponent(from)}`;
}

// Only the list itself is accepted: a shared or edited detail address cannot
// send the reader elsewhere.
export function safeListHref(
  value: string | string[] | undefined,
  base: string,
) {
  const from = firstValue(value);
  if (from === undefined) {
    return base;
  }
  if (from === base || from.startsWith(`${base}?`)) {
    return from;
  }
  return base;
}
