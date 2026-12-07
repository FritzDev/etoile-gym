import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ListFilterForm } from "@/components/list-filter-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { listHref } from "@/lib/core/list-url";
import { parsePageNumber } from "@/lib/core/pagination";
import {
  countMyReservations,
  type MyReservationCounts,
  type MyReservationTab,
  parseMyReservationFilters,
  readMyReservationsPages,
} from "@/lib/reservations/my-reservations";
import { MyReservationsList } from "./my-reservations-list";

export const metadata: Metadata = { title: "Mes réservations" };

const base = "/portal/reservations";

const tabs: { value: MyReservationTab; label: string }[] = [
  { value: "current", label: "En cours" },
  { value: "past", label: "Terminées" },
];

export default function ReservationsPage({
  searchParams,
}: PageProps<"/portal/reservations">) {
  return (
    <div className="grid gap-4">
      <h1 className="font-heading text-[26px] font-bold tracking-tight text-primary lg:text-[28px]">
        Mes réservations
      </h1>
      <Suspense fallback={<ReservationsSkeleton />}>
        <MyReservations searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function MyReservations({
  searchParams,
}: {
  searchParams: PageProps<"/portal/reservations">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below, which are the account's own and never cached.
  const user = await requireAccess("COACH");
  const params = (await searchParams) ?? {};
  const filters = parseMyReservationFilters(params);
  const pageCount = parsePageNumber(params.p);
  const [page, counts] = await Promise.all([
    readMyReservationsPages(db, { coachId: user.id }, filters, pageCount),
    countMyReservations(db, { coachId: user.id }, filters.search),
  ]);
  const searched = filters.search !== "";
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-4">
      <ReservationTabs
        current={filters.tab}
        counts={counts}
        search={filters.search}
      />

      <div className="rounded-2xl border border-border bg-card p-3">
        <ListFilterForm
          key={JSON.stringify(filters)}
          action={base}
          search={filters.search}
          searchPlaceholder="Équipe ou costume"
          preserve={{
            tab: filters.tab === "past" ? "past" : undefined,
          }}
          active={searched}
        />
      </div>

      {page.items.length === 0 ? (
        <EmptyState tab={filters.tab} searched={searched} />
      ) : (
        <MyReservationsList
          key={listKey}
          initialItems={page.items}
          initialNextCursor={page.nextCursor}
          loadedPages={page.pages}
          filters={filters}
        />
      )}
    </div>
  );
}

function ReservationTabs({
  current,
  counts,
  search,
}: {
  current: MyReservationTab;
  counts: MyReservationCounts;
  search: string;
}) {
  return (
    <nav
      aria-label="Statut des réservations"
      className="grid grid-cols-2 gap-1 rounded-[14px] bg-secondary p-1"
    >
      {tabs.map((tab) => {
        const active = current === tab.value;
        return (
          <Link
            key={tab.value}
            href={listHref(
              base,
              {
                q: search || undefined,
                tab: tab.value === "past" ? "past" : undefined,
              },
              1,
            )}
            aria-current={active ? "page" : undefined}
            aria-label={`${tab.label}, ${counts[tab.value]} réservation${
              counts[tab.value] > 1 ? "s" : ""
            }`}
            className={`flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] px-2 text-sm ${
              active
                ? "bg-card font-semibold text-primary shadow-sm"
                : "font-medium text-muted-foreground hover:bg-muted"
            }`}
          >
            <span>{tab.label}</span>
            <span aria-hidden="true">·</span>
            <span>{counts[tab.value]}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function EmptyState({
  tab,
  searched,
}: {
  tab: MyReservationTab;
  searched: boolean;
}) {
  return (
    <div className="grid gap-2 rounded-2xl border border-border bg-card p-6 text-center">
      <p className="font-medium">
        {searched
          ? "Aucune réservation ne correspond à cette recherche."
          : tab === "current"
            ? "Aucune réservation en cours."
            : "Aucune réservation terminée."}
      </p>
      {searched ? (
        <>
          <p className="text-sm text-muted-foreground">
            Modifiez la recherche.
          </p>
          <p>
            <Link
              href={listHref(base, {
                tab: tab === "past" ? "past" : undefined,
              })}
              className="underline"
            >
              Tout effacer
            </Link>
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {tab === "current"
            ? "Vos réservations confirmées apparaîtront ici."
            : "Vos réservations rendues ou annulées apparaîtront ici."}
        </p>
      )}
    </div>
  );
}

function ReservationsSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-12 w-full rounded-[14px] bg-secondary" />
      <Skeleton className="h-16 w-full rounded-xl bg-secondary" />
      {["one", "two", "three"].map((key) => (
        <div
          key={key}
          className="grid gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="grid gap-2">
              <Skeleton className="h-4 w-32 bg-secondary" />
              <Skeleton className="h-3 w-24 bg-muted" />
            </div>
            <Skeleton className="h-6 w-16 rounded-full bg-muted" />
          </div>
          <Skeleton className="h-10 w-full rounded-[10px] bg-muted" />
          <Skeleton className="h-10 w-full rounded-[10px] bg-muted" />
        </div>
      ))}
    </div>
  );
}
