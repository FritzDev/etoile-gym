import type { CatalogueFilters } from "@/lib/catalogue/catalogue-browse";

// The catalogue's address, built in one place: the filter form, the next-page
// link and the address kept while scrolling must agree, or going back loses a
// filter. `p` counts the loaded pages and is left out on the first one.
export type CatalogueQuery = {
  q?: string;
  category?: string;
  size?: string;
  color?: string;
  availability?: string;
};

export function catalogueHref(query: CatalogueQuery, page = 1) {
  const params = new URLSearchParams();
  if (query.q) {
    params.set("q", query.q);
  }
  if (query.category) {
    params.set("category", query.category);
  }
  if (query.size) {
    params.set("size", query.size);
  }
  if (query.color) {
    params.set("color", query.color);
  }
  if (query.availability && query.availability !== "all") {
    params.set("availability", query.availability);
  }
  if (page > 1) {
    params.set("p", String(page));
  }
  const search = params.toString();
  return search === "" ? "/portal/catalogue" : `/portal/catalogue?${search}`;
}

export function catalogueQuery(filters: CatalogueFilters): CatalogueQuery {
  return {
    q: filters.search,
    category: filters.category ?? undefined,
    size: filters.size ?? undefined,
    color: filters.color ?? undefined,
    availability: filters.availability,
  };
}

// The address a model's « Catalogue » link goes back to. Only the catalogue
// itself is accepted: a shared or edited detail address cannot send the coach
// elsewhere.
export function safeCatalogueHref(
  value: string | string[] | undefined,
): string {
  const from = Array.isArray(value) ? value[0] : value;
  if (from === undefined) {
    return "/portal/catalogue";
  }
  if (from === "/portal/catalogue" || from.startsWith("/portal/catalogue?")) {
    return from;
  }
  return "/portal/catalogue";
}
