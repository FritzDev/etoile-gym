"use client";

import { listHref } from "@/lib/core/list-url";
import type {
  MyReservation,
  MyReservationFilters,
} from "@/lib/reservations/my-reservations";
import { ListMore, useListPages } from "../list-pages";
import { loadMyReservationsPage } from "../list-pages.actions";
import { ReservationCard } from "./reservation-card";

const base = "/portal/reservations";

export function MyReservationsList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
}: {
  initialItems: MyReservation[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: MyReservationFilters;
}) {
  const query = {
    q: filters.search || undefined,
    status: filters.status ?? undefined,
  };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<MyReservation>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) =>
      loadMyReservationsPage({
        cursor,
        filters: { search: filters.search, status: filters.status },
      }),
    pageHref: href,
    storageKey: `my-reservations:${JSON.stringify(query)}`,
    failedMessage: "La suite des réservations n’a pas pu se charger.",
  });

  return (
    <div className="grid gap-3">
      <p className="px-1 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} réservation{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>
      {list.items.map((reservation) => (
        <ReservationCard key={reservation.id} reservation={reservation} />
      ))}
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </div>
  );
}
