import type { Metadata } from "next";
import { Suspense } from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import {
  hasActiveLossFilters,
  parseLossFilters,
  readLossesPages,
} from "@/lib/reservations/returns";
import { LossesScreen } from "./losses-list";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Manquants ou abîmés" };

export default function LossesPage({
  searchParams,
}: PageProps<"/portal/manage/losses">) {
  return (
    <div className="grid gap-4" data-wide>
      <header className="grid gap-2">
        <div className="flex items-start gap-3">
          <span className="lg:hidden">
            <RoundBackLink href="/portal/manage" label="Gestion" />
          </span>
          <h1 className="min-w-0 font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
            Manquants ou abîmés
          </h1>
        </div>
        <p className="text-[13px] leading-relaxed text-muted-foreground lg:text-sm">
          Ce qui n’est pas revenu d’une réservation rendue, et a quitté le
          stock.
        </p>
      </header>

      <Suspense fallback={<LossesSkeleton />}>
        <Losses searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Losses({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/losses">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseLossFilters(params);
  const pageCount = parsePageNumber(params.p);
  const page = await readLossesPages(db, filters, pageCount);
  const active = hasActiveLossFilters(filters);
  // The lines belong to this render: a fresh read mounts new ones. The search
  // and the chosen reading stay, since they are not keyed.
  const renderKey = crypto.randomUUID();

  return (
    <LossesScreen
      renderKey={renderKey}
      initialItems={page.items}
      initialNextCursor={page.nextCursor}
      loadedPages={page.pages}
      filters={filters}
      active={active}
    />
  );
}

function LossesSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-12 w-full rounded-[14px] bg-secondary lg:h-11 lg:max-w-md" />
      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3 lg:gap-4">
        {["one", "two", "three"].map((key) => (
          <div
            key={key}
            className="grid gap-3 rounded-2xl border border-border bg-card p-3.5"
          >
            <div className="flex items-center gap-3">
              <Skeleton className="size-11 shrink-0 rounded-xl bg-muted" />
              <div className="grid min-w-0 flex-1 gap-2">
                <Skeleton className="h-3.5 w-2/3 rounded-md bg-secondary" />
                <Skeleton className="h-3 w-1/2 rounded-md bg-muted" />
              </div>
            </div>
            <Skeleton className="h-11 w-full rounded-[10px] bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
