// The filters as a value: whether any is set, and how many the button names.
// Kept apart from catalogue-browse, which reads the database, so a client
// component can ask without pulling Prisma into its bundle.
import type { CatalogueFilters } from "@/lib/catalogue/catalogue-browse";

export function hasActiveFilters(filters: CatalogueFilters) {
  return (
    filters.search !== "" ||
    filters.category !== null ||
    filters.size !== null ||
    filters.color !== null ||
    filters.availability !== "all"
  );
}

// The number the filter button shows: the filters the sheet holds, not the
// search, which has its own field (docs/design/redesign/README.md, Catalogue).
export function activeFilterCount(filters: CatalogueFilters) {
  return (
    Number(filters.category !== null) +
    Number(filters.size !== null) +
    Number(filters.color !== null) +
    Number(filters.availability !== "all")
  );
}
