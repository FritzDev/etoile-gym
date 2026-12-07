import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import {
  type AdminReservationsEmpty,
  countAdminReservations,
  hasActiveAdminFilters,
  parseAdminReservationFilters,
  readAdminReservationsEmpty,
  readAdminReservationsPages,
} from "@/lib/reservations/admin-reservations";
import { listTeamOptions } from "@/lib/teams/teams";
import { AdminReservationsList } from "./admin-reservations-list";
import { ReservationFilters } from "./reservation-filters";

export const metadata: Metadata = { title: "Réservations" };

export default function ManageReservationsPage({
  searchParams,
}: PageProps<"/portal/manage/reservations">) {
  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3">
        <div className="lg:hidden">
          <BackLink href="/portal/manage" label="Gestion" />
        </div>
        <div className="grid gap-0.5">
          <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
            Réservations
          </h1>
          <p className="hidden text-sm text-muted-foreground lg:block">
            Trouver une équipe à la remise, marquer la sortie ou annuler.
          </p>
        </div>
      </div>

      <Suspense fallback={<ReservationsSkeleton />}>
        <ManageReservations searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ManageReservations({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/reservations">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below, which are never cached.
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseAdminReservationFilters(params);
  const pageCount = parsePageNumber(params.p);
  const [page, teams, counts] = await Promise.all([
    readAdminReservationsPages(db, filters, pageCount),
    listTeamOptions(db),
    countAdminReservations(db, filters),
  ]);
  const active = hasActiveAdminFilters(filters);
  const empty = readAdminReservationsEmpty(filters, counts);
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-4">
      <ReservationFilters filters={filters} teams={teams} counts={counts} />

      {page.items.length === 0 ? (
        <EmptyState kind={empty} active={active} />
      ) : (
        <AdminReservationsList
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

function EmptyState({
  kind,
  active,
}: {
  kind: AdminReservationsEmpty;
  // A filter is on: offer to clear it.
  active: boolean;
}) {
  if (kind === "none") {
    return (
      <div className="grid gap-2 rounded-2xl border border-border bg-card p-6 text-center">
        <p className="font-medium">Aucune réservation pour le moment.</p>
        <p className="text-sm text-muted-foreground">
          Les réservations des coaches apparaîtront ici.
        </p>
      </div>
    );
  }
  if (kind === "other-statuses") {
    return (
      <div className="grid gap-2 rounded-2xl border border-border bg-card p-6 text-center">
        <p className="font-medium">Rien à remettre pour le moment.</p>
        <p className="text-sm text-muted-foreground">
          Les réservations dans un autre statut sont accessibles par les
          filtres, au-dessus de la liste.
        </p>
      </div>
    );
  }
  return (
    <div className="grid gap-2 rounded-2xl border border-border bg-card p-6 text-center">
      <p className="font-medium">
        Aucune réservation ne correspond à ces filtres.
      </p>
      <p className="text-sm text-muted-foreground">
        Modifiez la recherche, le statut ou l’équipe.
      </p>
      {active ? (
        <p>
          <Link href="/portal/manage/reservations" className="underline">
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function ReservationsSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <div className="flex gap-2 overflow-hidden">
        {["one", "two", "three", "four"].map((key) => (
          <Skeleton key={key} className="h-11 w-24 rounded-full bg-secondary" />
        ))}
      </div>
      <Skeleton className="h-24 w-full rounded-2xl bg-secondary" />
      {["one", "two", "three"].map((key) => (
        <div
          key={key}
          className="grid gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="grid gap-2">
              <Skeleton className="h-4 w-32 bg-secondary" />
              <Skeleton className="h-3 w-40 bg-muted" />
            </div>
            <Skeleton className="h-6 w-16 rounded-full bg-muted" />
          </div>
          <Skeleton className="h-11 w-full rounded-[10px] bg-muted" />
        </div>
      ))}
    </div>
  );
}
