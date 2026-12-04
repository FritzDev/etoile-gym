import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import {
  hasActiveAdminFilters,
  parseAdminReservationFilters,
  readAdminReservationsPages,
} from "@/lib/reservations/admin-reservations";
import { reservationStatusLabels } from "@/lib/reservations/messages";
import { listTeamOptions } from "@/lib/teams/teams";
import { AdminReservationsList } from "./admin-reservations-list";

export const metadata: Metadata = { title: "Réservations" };

const statuses = ["RESERVED", "CHECKED_OUT", "RETURNED", "CANCELLED"] as const;

export default function ManageReservationsPage({
  searchParams,
}: PageProps<"/portal/manage/reservations">) {
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Réservations
          </h1>
        </CardHeader>
      </Card>

      <Suspense fallback={<PageSkeleton />}>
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
  const [page, teams] = await Promise.all([
    readAdminReservationsPages(db, filters, pageCount),
    listTeamOptions(db),
  ]);
  const active = hasActiveAdminFilters(filters);
  const listKey = crypto.randomUUID();

  return (
    <>
      <Card size="sm">
        <CardContent className="grid gap-3">
          <ListFilterForm
            key={JSON.stringify(filters)}
            action="/portal/manage/reservations"
            search={filters.search}
            searchPlaceholder="Coach, équipe ou costume"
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
              {
                name: "team",
                label: "Équipe",
                value: filters.teamId ?? "",
                options: [
                  { value: "", label: "Toutes les équipes" },
                  ...teams.map((team) => ({
                    value: team.id,
                    label: team.name,
                  })),
                ],
              },
            ]}
            active={active}
          />
        </CardContent>
      </Card>

      {page.items.length === 0 ? (
        <EmptyState active={active} />
      ) : (
        <AdminReservationsList
          key={listKey}
          initialItems={page.items}
          initialNextCursor={page.nextCursor}
          loadedPages={page.pages}
          filters={filters}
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
            ? "Aucune réservation ne correspond à ces filtres."
            : "Aucune réservation pour le moment."}
        </p>
        {active ? (
          <>
            <p className="text-sm text-muted-foreground">
              Modifiez la recherche, le statut ou l’équipe.
            </p>
            <p>
              <Link href="/portal/manage/reservations" className="underline">
                Tout effacer
              </Link>
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
