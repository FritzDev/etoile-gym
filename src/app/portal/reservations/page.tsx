import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Hint } from "@/components/hint";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { reservationStatusLabels } from "@/lib/reservations/messages";
import {
  hasActiveMyReservationFilters,
  parseMyReservationFilters,
  readMyReservationsPages,
} from "@/lib/reservations/my-reservations";
import { MyReservationsList } from "./my-reservations-list";

export const metadata: Metadata = { title: "Mes réservations" };

const statuses = ["RESERVED", "CHECKED_OUT", "RETURNED", "CANCELLED"] as const;

export default function ReservationsPage({
  searchParams,
}: PageProps<"/portal/reservations">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MyReservations searchParams={searchParams} />
    </Suspense>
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
  const page = await readMyReservationsPages(
    db,
    { coachId: user.id },
    filters,
    pageCount,
  );
  const active = hasActiveMyReservationFilters(filters);
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-3">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Mes réservations
          </h1>
          <Hint>
            Tant qu’une réservation est réservée, vous pouvez annuler ou retirer
            une ligne, même après la fermeture des réservations.
          </Hint>
        </CardHeader>
        <CardContent className="grid gap-3">
          <ListFilterForm
            key={JSON.stringify(filters)}
            action="/portal/reservations"
            search={filters.search}
            searchPlaceholder="Équipe ou costume"
            selects={[
              {
                name: "status",
                label: "Statut",
                value: filters.status ?? "all",
                options: [
                  { value: "all", label: "Tous les statuts" },
                  ...statuses.map((status) => ({
                    value: status,
                    label: reservationStatusLabels[status],
                  })),
                ],
              },
            ]}
            active={active}
          />
          {page.items.length === 0 ? (
            <div className="grid gap-2 text-center">
              <p className="font-medium">
                {active
                  ? "Aucune réservation ne correspond à cette recherche."
                  : "Aucune réservation pour le moment."}
              </p>
              {active ? (
                <p>
                  <Link href="/portal/reservations" className="underline">
                    Tout effacer
                  </Link>
                </p>
              ) : null}
            </div>
          ) : (
            <MyReservationsList
              key={listKey}
              initialItems={page.items}
              initialNextCursor={page.nextCursor}
              loadedPages={page.pages}
              filters={filters}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
