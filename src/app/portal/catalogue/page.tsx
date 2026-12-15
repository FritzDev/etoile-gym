import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import {
  parseCatalogueFilters,
  readCatalogueFilterOptions,
  readCataloguePages,
  resolveCatalogueCategory,
  resolveCatalogueColor,
  resolveCatalogueSize,
} from "@/lib/catalogue/catalogue-browse";
import { hasActiveFilters } from "@/lib/catalogue/filter-state";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { CatalogueBasketButton } from "./catalogue-basket-button";
import {
  CatalogueFilterSheet,
  CatalogueFilterSidebar,
} from "./catalogue-filters";
import { CatalogueList } from "./catalogue-list";
import { CatalogueCategoryChips, CatalogueSearch } from "./catalogue-search";

export const metadata: Metadata = { title: "Catalogue" };

export default function CataloguePage({
  searchParams,
}: PageProps<"/portal/catalogue">) {
  return (
    <Suspense fallback={<CatalogueSkeleton />}>
      <Catalogue searchParams={searchParams} />
    </Suspense>
  );
}

async function Catalogue({
  searchParams,
}: {
  searchParams: PageProps<"/portal/catalogue">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below.
  const user = await requireAccess("COACH");
  const params = (await searchParams) ?? {};
  const parsed = parseCatalogueFilters(params);
  // The address counts the loaded pages: a reload, or a return from a model,
  // rebuilds the same list without starting from the top (docs/DECISIONS.md,
  // 044).
  const pageNumber = parsePageNumber(params.p);
  // Filters read the whole catalogue, never only the page on screen.
  const { sizes, colours, categories } = await readCatalogueFilterOptions(db);
  // Show the catalogue's own values in the controls, and ignore a size that no
  // active variant offers, a colour that no active model has or a category no
  // active row matches: the list and the controls must agree.
  const resolvedSize = resolveCatalogueSize(sizes, parsed.size);
  const resolvedColour = resolveCatalogueColor(colours, parsed.color);
  const resolvedCategory = resolveCatalogueCategory(
    categories,
    parsed.category,
  );
  const filters = {
    ...parsed,
    size: resolvedSize?.value ?? null,
    color: resolvedColour?.id ?? null,
    category: resolvedCategory?.id ?? null,
  };
  // Read at request time, never from a cache: a coach sees the stock as it is
  // when the screen opens (docs/DECISIONS.md, 021). The filters are one read:
  // the sheet counts its own draft when it opens (docs/DECISIONS.md, 057).
  const page = await readCataloguePages(db, filters, pageNumber);
  const active = hasActiveFilters(filters);
  // The controls that hold the filters keep their own state: the search field,
  // the radios and the sheet's draft. Each follows a new address, so a link
  // such as « Tout effacer », the back button or a browser's forward never
  // leaves a control showing a filter the list no longer has.
  // The list belongs to this render: a fresh read mounts a new one, so what a
  // previous screen had loaded, and any page still on its way, cannot land in
  // it (docs/DECISIONS.md, 021, 044).
  const listKey = crypto.randomUUID();

  return (
    <div data-wide className="grid gap-4">
      <header className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center">
        <h1 className="font-heading text-[26px] font-bold tracking-tight text-primary lg:text-[28px]">
          Catalogue
        </h1>
        <div className="flex items-center gap-2 lg:col-start-2">
          <CatalogueSearch filters={filters} />
          <CatalogueFilterSheet
            filters={filters}
            sizes={sizes}
            colours={colours}
            categories={categories}
          />
        </div>
        <CatalogueCategoryChips filters={filters} categories={categories} />
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
        <CatalogueFilterSidebar
          filters={filters}
          sizes={sizes}
          colours={colours}
          categories={categories}
        />

        <section className="grid min-w-0 gap-3">
          {page.items.length === 0 ? (
            <EmptyState active={active} />
          ) : (
            <CatalogueList
              key={listKey}
              initialItems={page.items}
              initialNextCursor={page.nextCursor}
              loadedPages={page.pages}
              filters={filters}
              sizeLabel={resolvedSize?.label ?? null}
              colourName={resolvedColour?.name ?? null}
            />
          )}
          <CatalogueBasketButton userId={user.id} />
        </section>
      </div>
    </div>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <div className="grid gap-2 rounded-2xl border border-border bg-card p-5 text-center">
      <p className="font-medium">
        {active
          ? "Aucun costume ne correspond à ces filtres."
          : "Le catalogue est vide pour l’instant."}
      </p>
      {active ? (
        <>
          <p className="text-sm text-muted-foreground">
            Modifiez la recherche ou les filtres.
          </p>
          <p>
            <Link
              href="/portal/catalogue"
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
            >
              Tout effacer
            </Link>
          </p>
        </>
      ) : null}
    </div>
  );
}

function CatalogueSkeleton() {
  return (
    <div data-wide className="grid gap-4" role="status">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-8 w-40 bg-secondary" />
      <div className="flex gap-2">
        <Skeleton className="h-12 flex-1 bg-secondary" />
        <Skeleton className="size-12 shrink-0 bg-secondary" />
      </div>
      <div className="flex gap-2">
        {["one", "two", "three", "four"].map((key) => (
          <Skeleton key={key} className="h-11 w-20 shrink-0 bg-secondary" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {["one", "two", "three", "four"].map((key) => (
          <Skeleton key={key} className="aspect-[3/4] w-full bg-secondary" />
        ))}
      </div>
    </div>
  );
}
