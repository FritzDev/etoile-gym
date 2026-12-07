import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RoundBackLink } from "@/components/round-back-link";
import { requireAccess } from "@/lib/auth/session";
import {
  hasActiveColourFilters,
  nextColourSortOrder,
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
    <Suspense fallback={<PageSkeleton />}>
      <Colours searchParams={searchParams} />
    </Suspense>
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
  const [page, nextSortOrder] = await Promise.all([
    readColoursPages(db, filters, pageCount),
    nextColourSortOrder(db),
  ]);
  const active = hasActiveColourFilters(filters);
  // The list belongs to this render: a fresh read mounts a new one.
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-2.5">
        <RoundBackLink
          href="/portal/manage"
          label="Retour à la gestion"
          className="lg:hidden"
        />
        <div className="grid gap-1">
          <h1 className="font-heading text-[26px] font-bold tracking-[-0.01em] text-primary lg:text-[28px]">
            Couleurs
          </h1>
          <p className="text-sm text-muted-foreground">
            Proposées sur les costumes et dans le filtre du catalogue. Une
            couleur désactivée reste sur les costumes qui l’ont.
          </p>
        </div>
      </header>

      <ColoursScreen
        listKey={listKey}
        initialItems={page.items}
        initialNextCursor={page.nextCursor}
        loadedPages={page.pages}
        filters={filters}
        nextSortOrder={nextSortOrder}
        active={active}
      />
    </div>
  );
}
