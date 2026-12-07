"use client";

import { cn } from "cn";
import Link from "next/link";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import type { ReservationStatus } from "@/generated/prisma/enums";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import { itemHref, listHref } from "@/lib/core/list-url";
import type {
  AdminReservation,
  AdminReservationFilters,
} from "@/lib/reservations/admin-reservations";
import { ListMore, useListPages } from "../../list-pages";
import { loadAdminReservationsPage } from "../../list-pages.actions";

const base = "/portal/manage/reservations";

// The next thing the admin does with a reservation, as its row offers it. The
// detail screen makes the same one its main button.
export function reservationActionLabel(status: ReservationStatus) {
  switch (status) {
    case "RESERVED":
      return "Marquer sorti";
    case "CHECKED_OUT":
      return "Enregistrer le retour";
    case "RETURNED":
    case "CANCELLED":
      return "Voir";
  }
}

function openLines(reservation: AdminReservation) {
  return reservation.lines.filter((line) => line.removedAt === null);
}

function piecesOf(reservation: AdminReservation) {
  return openLines(reservation).reduce(
    (total, line) => total + line.quantity,
    0,
  );
}

function modelsOf(reservation: AdminReservation) {
  return new Set(openLines(reservation).map((line) => line.costumeModelName))
    .size;
}

function itemsLabel(reservation: AdminReservation) {
  const models = modelsOf(reservation);
  return `${pieceCount(piecesOf(reservation))} · ${models} modèle${models > 1 ? "s" : ""}`;
}

// The loaded reservations: cards on a phone, a table on a computer
// (docs/design/redesign/README.md, Gestion → Réservations). Both read the same
// items and keep the same markers.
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

  return (
    <div className="grid gap-3">
      <p className="px-1 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} réservation{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>

      <ul data-layout="cards" className="grid gap-3 lg:hidden">
        {list.items.map((reservation) => (
          <li key={reservation.id}>
            <ReservationCard
              reservation={reservation}
              from={href(list.pages)}
            />
          </li>
        ))}
      </ul>

      <div
        data-layout="table"
        className="hidden overflow-hidden rounded-2xl border border-border bg-card lg:block"
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted text-left text-xs text-muted-foreground">
              <th scope="col" className="px-5 py-3 font-semibold">
                Équipe
              </th>
              <th scope="col" className="px-3 py-3 font-semibold">
                Coach
              </th>
              <th scope="col" className="px-3 py-3 font-semibold">
                Costumes
              </th>
              <th scope="col" className="px-3 py-3 font-semibold">
                Date
              </th>
              <th scope="col" className="px-3 py-3 font-semibold">
                Statut
              </th>
              <th scope="col" className="px-5 py-3 text-right font-semibold">
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((reservation) => (
              <ReservationTableRow
                key={reservation.id}
                reservation={reservation}
                from={href(list.pages)}
              />
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-[13px] text-muted-foreground">
          <span>
            {list.items.length} réservation{list.items.length > 1 ? "s" : ""}
          </span>
          <span>Les plus récentes d’abord</span>
        </div>
      </div>

      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </div>
  );
}

function ReservationCard({
  reservation,
  from,
}: {
  reservation: AdminReservation;
  from: string;
}) {
  const link = itemHref(base, reservation.id, from);
  const action = reservationActionLabel(reservation.status);
  return (
    <article
      data-reservation={reservation.id}
      data-status={reservation.status}
      className="rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="grid min-w-0 gap-0.5">
          <Link
            href={link}
            className="font-heading text-base font-semibold break-words text-primary hover:underline"
          >
            {reservation.teamName}
          </Link>
          <span className="text-xs text-muted-foreground">
            {reservation.coachName} · {itemsLabel(reservation)} ·{" "}
            {formatDateTime(reservation.createdAt)}
          </span>
        </span>
        <ReservationStatusBadge status={reservation.status} />
      </div>
      <Link
        href={link}
        aria-label={`${action} — ${reservation.teamName}`}
        className="mt-3 flex min-h-11 items-center justify-center rounded-[12px] border border-border bg-muted px-3 text-sm font-semibold text-primary hover:bg-secondary"
      >
        {action}
      </Link>
    </article>
  );
}

function ReservationTableRow({
  reservation,
  from,
}: {
  reservation: AdminReservation;
  from: string;
}) {
  const link = itemHref(base, reservation.id, from);
  const action = reservationActionLabel(reservation.status);
  return (
    <tr
      data-reservation={reservation.id}
      data-status={reservation.status}
      className={cn("border-t border-border")}
    >
      <td className="px-5 py-3 font-semibold">
        <Link href={link} className="break-words text-primary hover:underline">
          {reservation.teamName}
        </Link>
      </td>
      <td className="px-3 py-3 text-muted-foreground">
        {reservation.coachName}
      </td>
      <td className="px-3 py-3 text-muted-foreground">
        {itemsLabel(reservation)}
      </td>
      <td className="px-3 py-3 text-muted-foreground">
        {formatDateTime(reservation.createdAt)}
      </td>
      <td className="px-3 py-3">
        <ReservationStatusBadge status={reservation.status} />
      </td>
      <td className="px-5 py-2 text-right">
        <Link
          href={link}
          aria-label={`${action} — ${reservation.teamName}`}
          className="inline-flex min-h-11 items-center rounded-[10px] border border-border bg-background px-3 text-[13px] font-medium whitespace-nowrap hover:bg-muted"
        >
          {action}
        </Link>
      </td>
    </tr>
  );
}
