"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { PersonSummary } from "@/components/person-summary";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import { Section } from "@/components/section";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import { itemHref, listHref } from "@/lib/core/list-url";
import { groupReservationsByPage } from "@/lib/reservations/admin-reservation-groups";
import type {
  AdminReservation,
  AdminReservationFilters,
} from "@/lib/reservations/admin-reservations";
import { ListMore, useListPages } from "../../list-pages";
import { loadAdminReservationsPage } from "../../list-pages.actions";

const base = "/portal/manage/reservations";

export function AdminReservationsList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
}: {
  initialItems: AdminReservation[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: AdminReservationFilters;
}) {
  const query = {
    q: filters.search || undefined,
    status:
      filters.status === "RESERVED" ? undefined : (filters.status ?? "all"),
    team: filters.teamId ?? undefined,
  };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<AdminReservation>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) =>
      loadAdminReservationsPage({
        cursor,
        filters: {
          search: filters.search,
          status: filters.status,
          teamId: filters.teamId,
        },
      }),
    pageHref: href,
    storageKey: `admin-reservations:${JSON.stringify(query)}`,
    failedMessage: "La suite des réservations n’a pas pu se charger.",
  });
  const groups = groupReservationsByPage(list.items);

  return (
    <>
      <p className="px-1 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} réservation{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>
      {groups.map((group) => (
        <Section
          // The same coach may start again on the next page: the first
          // reservation of each group is unique.
          key={group.reservations[0].id}
          heading={
            <PersonSummary
              headingLevel={2}
              name={group.coachName}
              personRole={group.coachRole}
              teams={group.coachTeams}
            />
          }
        >
          <ul className="grid gap-2">
            {group.reservations.map((reservation) => (
              <li key={reservation.id}>
                <ReservationRow
                  reservation={reservation}
                  from={href(list.pages)}
                />
              </li>
            ))}
          </ul>
        </Section>
      ))}
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </>
  );
}

function ReservationRow({
  reservation,
  from,
}: {
  reservation: AdminReservation;
  from: string;
}) {
  const openLines = reservation.lines.filter((line) => line.removedAt === null);
  const pieces = openLines.reduce((total, line) => total + line.quantity, 0);

  return (
    <Link
      href={itemHref(base, reservation.id, from)}
      data-reservation={reservation.id}
      data-status={reservation.status}
      className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-medium break-words">{reservation.teamName}</span>
        <span className="text-sm text-muted-foreground">
          {pieceCount(pieces)} · réservée le{" "}
          {formatDateTime(reservation.createdAt)}
        </span>
      </span>
      <ReservationStatusBadge status={reservation.status} />
      <ChevronRightIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    </Link>
  );
}
