import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import {
  parseCategoryFilters,
  readCategoryPages,
} from "@/lib/catalogue/category-list";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { CategoriesScreen } from "./categories-screen";

export const metadata: Metadata = { title: "Catégories" };

export default function CategoriesPage({
  searchParams,
}: PageProps<"/portal/manage/categories">) {
  return (
    <div className="grid gap-4">
      <header className="flex items-start gap-3">
        <span className="lg:hidden">
          <RoundBackLink href="/portal/manage" label="Gestion" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
            Catégories
          </h1>
          <p className="hidden text-sm text-muted-foreground lg:block">
            Proposées sur les costumes et dans les filtres du catalogue. Une
            catégorie désactivée reste sur les costumes qui l’ont.
          </p>
        </div>
        <Link
          href="/portal/manage/categories/new"
          aria-label="Ajouter une catégorie"
          className="fixed right-5 bottom-24 z-30 flex h-14 items-center gap-2 rounded-[18px] bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-lg hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:static lg:h-11 lg:rounded-xl lg:px-4 lg:text-sm lg:shadow-none"
        >
          <PlusIcon aria-hidden="true" className="size-5 lg:size-4" />
          <span className="lg:hidden">Catégorie</span>
          <span className="hidden lg:inline">Ajouter une catégorie</span>
        </Link>
      </header>

      <Suspense fallback={<CategoriesSkeleton />}>
        <Categories searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Categories({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/categories">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseCategoryFilters(params);
  const pageCount = parsePageNumber(params.p);
  const page = await readCategoryPages(db, filters, pageCount);
  // The list belongs to this render: a fresh read mounts a new one.
  const listKey = crypto.randomUUID();

  return (
    <CategoriesScreen
      listKey={listKey}
      initialItems={page.items}
      initialNextCursor={page.nextCursor}
      loadedPages={page.pages}
      filters={filters}
    />
  );
}

function CategoriesSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <div className="flex gap-2 lg:hidden">
        {["active", "deactivated", "all"].map((key) => (
          <Skeleton
            key={key}
            className="h-11 w-20 shrink-0 rounded-full bg-secondary"
          />
        ))}
      </div>
      <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border">
        {["one", "two", "three", "four"].map((key) => (
          <div
            key={key}
            className="flex items-center gap-3 bg-card px-4 py-3.5"
          >
            <Skeleton className="size-10 shrink-0 rounded-full bg-secondary" />
            <div className="grid min-w-0 flex-1 gap-2">
              <Skeleton className="h-3.5 w-1/3 rounded-md bg-secondary" />
              <Skeleton className="h-3 w-2/3 rounded-md bg-muted" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
