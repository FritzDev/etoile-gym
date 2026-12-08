import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import {
  hasActiveColourFilters,
  parseColourFilters,
  readColoursPages,
} from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { ColoursScreen } from "./colours-screen";

export const metadata: Metadata = { title: "Couleurs" };

export default function ColoursPage({
  searchParams,
}: PageProps<"/portal/manage/colours">) {
  return (
    <div className="grid gap-4">
      <header className="flex items-start gap-3">
        <span className="lg:hidden">
          <RoundBackLink href="/portal/manage" label="Gestion" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
            Couleurs
          </h1>
          <p className="hidden text-sm text-muted-foreground lg:block">
            Proposées sur les costumes et dans le filtre du catalogue. Une
            couleur désactivée reste sur les costumes qui l’ont.
          </p>
        </div>
        <Link
          href="/portal/manage/colours/new"
          aria-label="Ajouter une couleur"
          className="fixed right-5 bottom-24 z-30 flex h-14 items-center gap-2 rounded-[18px] bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-lg hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:static lg:h-11 lg:rounded-xl lg:px-4 lg:text-sm lg:shadow-none"
        >
          <PlusIcon aria-hidden="true" className="size-5 lg:size-4" />
          <span className="lg:hidden">Couleur</span>
          <span className="hidden lg:inline">Ajouter une couleur</span>
        </Link>
      </header>

      <Suspense fallback={<ColoursSkeleton />}>
        <Colours searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Colours({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/colours">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below, which are never cached.
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseColourFilters(params);
  const pageCount = parsePageNumber(params.p);
  const page = await readColoursPages(db, filters, pageCount);
  const active = hasActiveColourFilters(filters);
  // The list belongs to this render: a fresh read mounts a new one.
  const listKey = crypto.randomUUID();

  return (
    <ColoursScreen
      listKey={listKey}
      initialItems={page.items}
      initialNextCursor={page.nextCursor}
      loadedPages={page.pages}
      filters={filters}
      active={active}
    />
  );
}

function ColoursSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      {/* The search, the status and their button, as ListFilterForm stacks
          them. */}
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-3">
        {["search", "status"].map((key) => (
          <div key={key} className="grid gap-2">
            <Skeleton className="h-3.5 w-24 rounded-md bg-secondary" />
            <Skeleton className="h-11 w-full rounded-lg bg-muted" />
          </div>
        ))}
        <Skeleton className="h-11 w-full rounded-lg bg-secondary" />
      </div>
      <div className="grid gap-2">
        <Skeleton className="h-3 w-20 rounded-md bg-muted" />
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
          {["one", "two", "three", "four", "five", "six"].map((key) => (
            <div
              key={key}
              className="flex items-center gap-2 rounded-[14px] border border-border bg-card p-2.5 lg:gap-3 lg:p-3"
            >
              <Skeleton className="size-8 shrink-0 rounded-[9px] bg-muted lg:size-10 lg:rounded-xl" />
              <div className="grid min-w-0 flex-1 gap-1.5">
                <Skeleton className="h-3.5 w-3/4 rounded-md bg-secondary" />
                <Skeleton className="h-3 w-1/2 rounded-md bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
