"use client";

import { useState } from "react";
import { listHref } from "@/lib/core/list-url";
import type {
  MyReservation,
  MyReservationFilters,
} from "@/lib/reservations/my-reservations";
import { ListMore, useListPages } from "../list-pages";
import { loadMyReservationsPage } from "../list-pages.actions";
import { ReservationCard, ReservationDetail } from "./reservation-card";

const base = "/portal/reservations";

// The loaded reservations of one tab, with their next pages. A phone shows a
// card per reservation; a computer keeps a list of summaries beside the chosen
// reservation (docs/design/redesign/README.md, screens → Coach). Both read the
// same items, so a page, a status or a search never disagrees between them.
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
    tab: filters.tab === "past" ? "past" : undefined,
  };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<MyReservation>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) =>
      loadMyReservationsPage({
        cursor,
        filters: { search: filters.search, tab: filters.tab },
      }),
    pageHref: href,
    storageKey: `my-reservations:${JSON.stringify(query)}`,
    failedMessage: "La suite des réservations n’a pas pu se charger.",
  });
  const [selectedId, setSelectedId] = useState(initialItems[0]?.id ?? null);
  const selected =
    list.items.find(({ id }) => id === selectedId) ?? list.items[0] ?? null;

  return (
    <div className="grid gap-3">
      <p className="px-1 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} réservation{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-6">
        <div className="grid gap-3">
          {list.items.map((reservation) => (
            <ReservationCard
              key={reservation.id}
              reservation={reservation}
              selected={reservation.id === selected?.id}
              onSelect={() => setSelectedId(reservation.id)}
            />
          ))}
        </div>
        {selected === null ? null : (
          <aside
            data-reservation-detail
            aria-label="Détail de la réservation"
            className="hidden lg:block"
          >
            <ReservationDetail reservation={selected} />
          </aside>
        )}
      </div>

      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </div>
  );
}
