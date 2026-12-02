import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import {
  hasActiveFilters,
  parseCatalogueFilters,
  readCatalogueFilterOptions,
  readCataloguePages,
  resolveCatalogueColor,
  resolveCatalogueSize,
} from "@/lib/catalogue/catalogue-browse";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { BookingWindowNotice } from "../booking-window-notice";
import { CatalogueFilterForm } from "./catalogue-filters";
import { CatalogueList } from "./catalogue-list";

export const metadata: Metadata = { title: "Catalogue" };

export default function CataloguePage({
  searchParams,
}: PageProps<"/portal/catalogue">) {
  return (
    <div className="grid gap-3">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Catalogue
          </h1>
          <CardDescription>
            Les costumes du gala et ce qu’il en reste.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<CatalogueSkeleton />}>
        <Catalogue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalogue({
  searchParams,
}: {
  searchParams: PageProps<"/portal/catalogue">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // booking notice below, which reads the database too.
  await requireAccess("COACH");
  const params = (await searchParams) ?? {};
  const parsed = parseCatalogueFilters(params);
  // The address counts the loaded pages: a reload, or a return from a model,
  // rebuilds the same list without starting from the top (docs/DECISIONS.md,
  // 044).
  const pageNumber = parsePageNumber(params.p);
  // Filters read the whole catalogue, never only the page on screen.
  const { sizes, colours } = await readCatalogueFilterOptions(db);
  // Show the catalogue's own values in the selects, and ignore a size that no
  // active variant offers or a colour that no active model has: the list and
  // the selects must agree.
  const resolvedSize = resolveCatalogueSize(sizes, parsed.size);
  const resolvedColour = resolveCatalogueColor(colours, parsed.color);
  const filters = {
    ...parsed,
    size: resolvedSize?.value ?? null,
    color: resolvedColour?.id ?? null,
  };
  // Read at request time, never from a cache: a coach sees the stock as it is
  // when the screen opens (docs/DECISIONS.md, 021).
  const page = await readCataloguePages(db, filters, pageNumber);
  const active = hasActiveFilters(filters);
  // The list belongs to this render: a fresh read mounts a new one, so what a
  // previous screen had loaded, and any page still on its way, cannot land in
  // it (docs/DECISIONS.md, 021, 044).
  const listKey = crypto.randomUUID();

  return (
    <>
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <BookingWindowNotice />
      </Suspense>

      <Card size="sm">
        <CardContent>
          <CatalogueFilterForm
            key={JSON.stringify(filters)}
            filters={filters}
            sizes={sizes}
            colours={colours}
            active={active}
          />
        </CardContent>
      </Card>

      {page.items.length === 0 ? (
        <EmptyState active={active} />
      ) : (
        <CatalogueList
          key={listKey}
          initialItems={page.items}
          initialNextCursor={page.nextCursor}
          loadedPages={page.pages}
          filters={filters}
          size={resolvedSize?.label ?? null}
          colour={resolvedColour}
        />
      )}
    </>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <Card>
      <CardContent className="grid gap-2 text-center">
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
              <Link href="/portal/catalogue" className="underline">
                Tout effacer
              </Link>
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function CatalogueSkeleton() {
  return (
    <div className="grid gap-3" role="status">
      <span className="sr-only">Chargement…</span>
      <Card size="sm">
        <CardContent className="grid gap-2">
          <Skeleton className="h-11 w-full bg-secondary" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-11 w-full bg-secondary" />
            <Skeleton className="h-11 w-full bg-secondary" />
          </div>
          <Skeleton className="h-11 w-full bg-secondary" />
          <Skeleton className="h-11 w-full bg-secondary" />
        </CardContent>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        {["one", "two", "three", "four"].map((key) => (
          <Skeleton key={key} className="h-24 w-full bg-secondary" />
        ))}
      </div>
    </div>
  );
}
