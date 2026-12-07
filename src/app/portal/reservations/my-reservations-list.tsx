"use client";

import { useEffect, useRef, useState } from "react";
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

  // The server keys this list on each read, so an action's refresh remounts it
  // (list-pages.tsx): keeping the choice here lets a computer's detail panel
  // stay on the reservation the coach was working on, instead of jumping back
  // to the first one.
  const selectionKey = `my-reservations-selected:${JSON.stringify(query)}`;
  const restoredSelection = useRef(false);
  useEffect(() => {
    if (restoredSelection.current) {
      return;
    }
    restoredSelection.current = true;
    try {
      const stored = sessionStorage.getItem(selectionKey);
      if (stored !== null) {
        setSelectedId(stored);
      }
    } catch {
      // Storage can be blocked: the first reservation stays chosen.
    }
  }, [selectionKey]);

  function selectReservation(id: string) {
    setSelectedId(id);
    try {
      sessionStorage.setItem(selectionKey, id);
    } catch {
      // Storage can be blocked: the choice only lasts this instance.
    }
  }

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
              onSelect={() => selectReservation(reservation.id)}
            />
          ))}
        </div>
        {selected === null ? null : (
          // Every reservation's lines and actions are rendered here as well as
          // in its card below lg, and CSS shows only the copy of the current
          // breakpoint: one markup for both layouts, and a detail panel that
          // is already in the document when a wide screen shows it.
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
