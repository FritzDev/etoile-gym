import { cn } from "cn";
import { useEffect, useState } from "react";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import { useHydrated } from "@/components/use-hydrated";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import type {
  MyReservation,
  MyReservationLine,
} from "@/lib/reservations/my-reservations";
import {
  CancelReservationButton,
  ChangeLineButton,
} from "./reservation-actions";

// The date that says where the reservation sits in its life cycle. The mock's
// sentence changes with the status (docs/design/redesign/README.md, screens →
// Coach); a missing stamp falls back to the booking date.
function dateLabel(reservation: MyReservation) {
  switch (reservation.status) {
    case "RESERVED":
      return `Réservée le ${formatDateTime(reservation.createdAt)}`;
    case "CHECKED_OUT":
      return `Sortie le ${formatDateTime(
        reservation.checkedOutAt ?? reservation.createdAt,
      )}`;
    case "RETURNED":
      return `Rendue le ${formatDateTime(
        reservation.returnedAt ?? reservation.createdAt,
      )}`;
    case "CANCELLED":
      return `Annulée le ${formatDateTime(
        reservation.cancelledAt ?? reservation.createdAt,
      )}`;
  }
}

// What a line did after the booking: removed before checkout, or returned with
// what did not come back. A removed line stays in the history
// (docs/DECISIONS.md, 010 and 028).
function lineNote(line: MyReservationLine) {
  if (line.removedAt !== null) {
    return `Retirée le ${formatDateTime(line.removedAt)}`;
  }
  if (line.returnedQty === null) {
    return null;
  }
  const missing = line.quantity - line.returnedQty;
  return `Rendues : ${line.returnedQty}${
    missing > 0 ? ` · Manquantes ou abîmées : ${missing}` : ""
  }`;
}

function pieces(reservation: MyReservation) {
  return reservation.lines
    .filter((line) => line.removedAt === null)
    .reduce((total, line) => total + line.quantity, 0);
}

// Choosing a summary only shows something in the master-detail layout, which
// starts at Tailwind's lg (my-reservations-list.tsx). Below it the card already
// holds everything, so it must not announce a toggle that changes nothing.
function useSelectableSummary() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 64rem)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

// One reservation of the signed-in coach. On a phone it is the whole card, with
// its lines and actions; on a computer it is the summary that chooses the
// reservation shown in the detail panel beside it.
export function ReservationCard({
  reservation,
  selected,
  onSelect,
}: {
  reservation: MyReservation;
  selected: boolean;
  onSelect: () => void;
}) {
  const editable = reservation.status === "RESERVED";
  const selectable = useSelectableSummary();
  // A tap lost before hydration would leave the detail panel on another
  // reservation (docs/lessons-learned.md, L35): the summary waits for it.
  const hydrated = useHydrated();

  return (
    <article
      data-reservation={reservation.id}
      data-status={reservation.status}
      className={cn(
        "rounded-2xl border border-border bg-card p-4",
        // A ring marks the choice without changing the card's width, which a
        // thicker border would and every card below it would shift by a pixel.
        selected && "lg:border-primary lg:ring-2 lg:ring-primary",
      )}
    >
      <button
        type="button"
        data-summary
        disabled={!hydrated}
        aria-pressed={selectable ? selected : undefined}
        onClick={onSelect}
        className="flex min-h-11 w-full items-start justify-between gap-3 text-left"
      >
        <span className="grid min-w-0 gap-0.5">
          <span className="font-heading text-base font-semibold break-words text-primary">
            {reservation.teamName}
          </span>
          <span className="text-xs text-muted-foreground">
            {dateLabel(reservation)} · {pieceCount(pieces(reservation))}
          </span>
        </span>
        <ReservationStatusBadge status={reservation.status} />
      </button>

      <div className="mt-3 grid gap-3 lg:hidden">
        <ReservationLines reservation={reservation} editable={editable} />
        {editable ? (
          <CancelReservationButton
            reservationId={reservation.id}
            teamName={reservation.teamName}
          />
        ) : null}
      </div>
    </article>
  );
}

// The chosen reservation on a computer: its lines, the same actions a phone
// shows, and the sentence that says what is still possible.
export function ReservationDetail({
  reservation,
}: {
  reservation: MyReservation;
}) {
  const editable = reservation.status === "RESERVED";

  return (
    <section className="grid gap-4 rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="font-heading text-[22px] font-bold break-words text-primary">
            {reservation.teamName}
          </h2>
          <p className="text-sm text-muted-foreground">
            {dateLabel(reservation)} · {pieceCount(pieces(reservation))}
          </p>
        </div>
        <ReservationStatusBadge status={reservation.status} />
      </div>

      <ReservationLines reservation={reservation} editable={editable} />

      {editable ? (
        <div className="grid gap-3 border-t border-border pt-4">
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Vous pouvez modifier ou annuler tant que les costumes ne sont pas
            sortis.
          </p>
          <CancelReservationButton
            reservationId={reservation.id}
            teamName={reservation.teamName}
          />
        </div>
      ) : null}
    </section>
  );
}

function ReservationLines({
  reservation,
  editable,
}: {
  reservation: MyReservation;
  editable: boolean;
}) {
  return (
    <ul className="grid gap-1.5">
      {reservation.lines.map((line) => {
        const removed = line.removedAt !== null;
        const note = lineNote(line);
        return (
          <li
            key={line.id}
            data-line={line.id}
            data-removed={removed ? "true" : undefined}
            className={cn(
              "grid gap-1 rounded-[10px] bg-muted px-2.5 py-2",
              removed && "text-muted-foreground",
            )}
          >
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "min-w-0 flex-1 text-sm",
                  removed && "line-through",
                )}
              >
                <span className="font-medium break-words">
                  {line.costumeModelName}
                </span>
                <span className="text-muted-foreground"> · {line.label}</span>
              </span>
              <span className="text-sm font-semibold">×{line.quantity}</span>
              {editable && !removed ? (
                <ChangeLineButton
                  reservationId={reservation.id}
                  teamName={reservation.teamName}
                  line={line}
                />
              ) : null}
            </div>
            {note === null ? null : (
              <span className="text-[13px] text-muted-foreground">{note}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
