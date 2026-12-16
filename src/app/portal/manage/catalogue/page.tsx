import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import {
  hasActiveModelFilters,
  parseModelFilters,
  readModelPages,
  resolveModelCategory,
} from "@/lib/catalogue/catalogue";
import { listActiveCategories } from "@/lib/catalogue/category-list";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { CatalogueModels } from "./catalogue-model-list";
import { CostumeFilters } from "./costume-filters";

export const metadata: Metadata = { title: "Costumes" };

export default function CataloguePage({
  searchParams,
}: PageProps<"/portal/manage/catalogue">) {
  return (
    <Suspense fallback={<CatalogueSkeleton />}>
      <Catalogue searchParams={searchParams} />
    </Suspense>
  );
}

async function Catalogue({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/catalogue">["searchParams"];
}) {
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const parsed = parseModelFilters(params);
  // The category chips are the active categories, in their order; an unknown
  // or old id in the address is ignored, so the list still opens
  // (docs/DECISIONS.md, 067).
  const categories = await listActiveCategories(db);
  const filters = {
    ...parsed,
    category: resolveModelCategory(categories, parsed.category)?.id ?? null,
  };
  const pageNumber = parsePageNumber(params.p);
  const activeFilters = hasActiveModelFilters(filters);
  const page = await readModelPages(db, filters, pageNumber);
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-4">
      <header className="flex items-start gap-3">
        <RoundBackLink
          href="/portal/manage"
          label="Gestion"
          className="lg:hidden"
        />
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
            Costumes
          </h1>
          <p className="hidden text-sm text-muted-foreground lg:block">
            Les costumes du gala, leurs tailles et leur stock.
          </p>
        </div>
        <Link
          href="/portal/manage/catalogue/new"
          className="fixed right-5 bottom-[calc(3.5rem+1rem+env(safe-area-inset-bottom))] z-30 inline-flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:static lg:size-auto lg:h-11 lg:gap-2 lg:rounded-xl lg:px-4 lg:text-sm lg:font-semibold lg:shadow-none"
        >
          <PlusIcon aria-hidden="true" className="size-6 lg:size-4" />
          <span className="sr-only lg:not-sr-only">Ajouter un costume</span>
        </Link>
      </header>

      <CostumeFilters
        filters={filters}
        categories={categories}
        active={activeFilters}
      />

      <CatalogueModels
        key={listKey}
        page={page}
        filters={filters}
        activeFilters={activeFilters}
      />
    </div>
  );
}

function CatalogueSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <div className="flex items-center gap-3">
        <Skeleton className="size-11 shrink-0 rounded-full bg-secondary lg:hidden" />
        <div className="grid flex-1 gap-2">
          <Skeleton className="h-7 w-40 rounded-lg bg-secondary" />
          <Skeleton className="hidden h-4 w-72 rounded-md bg-muted lg:block" />
        </div>
        <Skeleton className="hidden h-11 w-40 rounded-xl bg-secondary lg:block" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-11 flex-1 rounded-xl bg-card" />
        <Skeleton className="h-11 w-28 rounded-xl bg-card" />
      </div>
      <div className="flex flex-wrap gap-2">
        {["one", "two", "three", "four"].map((key) => (
          <Skeleton key={key} className="h-10 w-20 rounded-full bg-secondary" />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {["one", "two", "three", "four"].map((key) => (
          <div
            key={key}
            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-col sm:items-stretch sm:gap-0 sm:p-0"
          >
            <Skeleton className="size-12 shrink-0 rounded-xl bg-muted sm:h-28 sm:w-full sm:rounded-none" />
            <div className="grid flex-1 content-center gap-2 sm:p-3.5">
              <Skeleton className="h-3.5 w-4/5 rounded-md bg-secondary" />
              <Skeleton className="h-3 w-1/2 rounded-md bg-muted" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
