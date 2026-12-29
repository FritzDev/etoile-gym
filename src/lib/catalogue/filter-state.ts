// The filters as a value: whether any is set, and how many the button names.
// Kept apart from catalogue-browse, which reads the database, so a client
// component can ask without pulling Prisma into its bundle.
import type { CatalogueFilters } from "@/lib/catalogue/catalogue-browse";

export function hasActiveFilters(filters: CatalogueFilters) {
  return (
    filters.search !== "" ||
    filters.category !== null ||
    filters.sizes.length > 0 ||
    filters.colors.length > 0
  );
}

// The number the filter button shows: the filters the sheet holds, not the
// search, which has its own field (docs/design/redesign/README.md, Catalogue).
export function activeFilterCount(filters: CatalogueFilters) {
  return (
    Number(filters.category !== null) +
    Number(filters.sizes.length > 0) +
    Number(filters.colors.length > 0)
  );
}

// Turns one value of a several-values filter on or off. The answer follows the
// order the filter offers its values in, so one choice has one address
// (docs/DECISIONS.md, 084).
export function toggleFilterValue(
  offered: readonly string[],
  chosen: readonly string[],
  value: string,
): string[] {
  const next = new Set(chosen);
  if (!next.delete(value)) {
    next.add(value);
  }
  return offered.filter((item) => next.has(item));
}
