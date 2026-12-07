import { cn } from "cn";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import type {
  AdminReservation,
  AdminReservationLine,
} from "@/lib/reservations/admin-reservations";

// The three steps of a reservation's life, as the detail's board shows them:
// the dates and the admins the database recorded (docs/GLOSSARY.md, life
// cycle). A cancellation stops the trail after the booking.
export function ReservationSteps({
  reservation,
}: {
  reservation: AdminReservation;
}) {
  if (reservation.status === "CANCELLED") {
    return (
      <ol aria-label="Étapes" className="grid grid-cols-2 gap-2 lg:gap-3">
        <Step label="Réservé" meta={formatDateTime(reservation.createdAt)} />
        <Step
          label="Annulé"
          meta={
            reservation.cancelledAt
              ? formatDateTime(reservation.cancelledAt)
              : "—"
          }
          state="cancelled"
        />
      </ol>
    );
  }

  return (
    <ol aria-label="Étapes" className="grid grid-cols-3 gap-2 lg:gap-3">
      <Step label="Réservé" meta={formatDateTime(reservation.createdAt)} />
      <Step
        label="Sorti"
        meta={stepMeta(reservation.checkedOutAt, reservation.checkedOutByName)}
        state={reservation.checkedOutAt ? "done" : "current"}
      />
      <Step
        label="Rendu"
        meta={stepMeta(reservation.returnedAt, reservation.returnedByName)}
        state={
          reservation.returnedAt
            ? "current"
            : reservation.status === "CHECKED_OUT"
              ? "current"
              : "pending"
        }
      />
    </ol>
  );
}

function stepMeta(date: Date | null, name: string | null) {
  if (!date) {
    return "En attente";
  }
  return `${formatDateTime(date)}${name ? ` · ${name}` : ""}`;
}

function Step({
  label,
  meta,
  state = "done",
}: {
  label: string;
  meta: string;
  state?: "done" | "current" | "pending" | "cancelled";
}) {
  return (
    <li className="grid gap-1.5">
      <span
        aria-hidden="true"
        className={cn(
          "h-1.5 rounded-full",
          state === "current" && "bg-brand",
          state === "done" && "bg-primary",
          state === "pending" && "bg-border",
          state === "cancelled" && "bg-status-neutral-foreground",
        )}
      />
      <span
        className={cn(
          "text-[13px]",
          state === "pending"
            ? "font-medium text-muted-foreground"
            : "text-primary",
          state === "current" && "font-semibold",
        )}
        aria-current={state === "current" ? "step" : undefined}
      >
        {label}
      </span>
      <span className="text-xs text-muted-foreground">{meta}</span>
    </li>
  );
}

// What happened to the reservation, with the dates and the admins the database
// recorded. The sentences name the life cycle's steps
// (docs/GLOSSARY.md, life cycle).
export function ReservationHistory({
  reservation,
}: {
  reservation: AdminReservation;
}) {
  const events = [
    `Réservée par ${reservation.coachName} · ${formatDateTime(reservation.createdAt)}`,
    reservation.checkedOutAt
      ? `Sortie le ${formatDateTime(reservation.checkedOutAt)}${
          reservation.checkedOutByName
            ? ` par ${reservation.checkedOutByName}`
            : ""
        }.`
      : null,
    reservation.returnedAt
      ? `Rendue le ${formatDateTime(reservation.returnedAt)}${
          reservation.returnedByName ? ` par ${reservation.returnedByName}` : ""
        }.`
      : null,
    reservation.cancelledAt
      ? `Annulée le ${formatDateTime(reservation.cancelledAt)}.`
      : null,
  ].filter((event): event is string => event !== null);

  const waiting =
    reservation.status === "RESERVED"
      ? "En attente de la remise des costumes."
      : reservation.status === "CHECKED_OUT"
        ? "En attente du retour des costumes."
        : null;

  return (
    <section className="grid gap-2 rounded-2xl border border-border bg-card p-4 lg:p-5">
      <h2 className="font-heading text-sm font-semibold text-primary">
        Historique
      </h2>
      <ul className="grid gap-1">
        {events.map((event) => (
          <li key={event} className="text-[13px] text-muted-foreground">
            {event}
          </li>
        ))}
      </ul>
      {waiting ? (
        <p className="text-[13px] text-muted-foreground">{waiting}</p>
      ) : null}
    </section>
  );
}

// The reservation's lines at the handout, before the return form takes over:
// what to give, or what came back. A removed line stays in the history.
export function ReservationLinesCard({
  lines,
  title,
  emptyMessage,
}: {
  lines: AdminReservationLine[];
  title: string;
  emptyMessage: string;
}) {
  const pieces = lines.reduce((total, line) => total + line.quantity, 0);
  return (
    <section className="rounded-2xl border border-border bg-card p-4 lg:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-base font-semibold text-primary">
          {title}
        </h2>
        {lines.length > 0 ? (
          <span className="text-xs text-muted-foreground">
            {pieceCount(pieces)}
          </span>
        ) : null}
      </div>
      {lines.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {lines.map((line) => (
            <LineRow
              key={line.id}
              line={line}
              removed={line.removedAt !== null}
              returned={line.returnedQty !== null}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// The line of one costume and size, with its quantity and, once the return is
// recorded, what came back and what did not.
export function LineRow({
  line,
  removed = false,
  returned = false,
}: {
  line: AdminReservationLine;
  removed?: boolean;
  returned?: boolean;
}) {
  const missing =
    line.returnedQty === null ? 0 : line.quantity - line.returnedQty;
  return (
    <li
      data-line={line.id}
      data-removed={removed ? "true" : undefined}
      className={cn(
        "flex items-center justify-between gap-3 rounded-[10px] border border-border px-3 py-2.5",
        removed && "bg-muted text-muted-foreground line-through",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium break-words">
          {line.costumeModelName} — taille {line.label}
        </span>
        {returned ? (
          <span className="block text-[13px] text-muted-foreground">
            Rendues : {line.returnedQty}
            {missing > 0
              ? ` · Manquant ou abîmé : ${missing}`
              : " · rien de manquant"}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 rounded-full bg-secondary px-3 py-1 font-heading text-sm font-semibold text-secondary-foreground">
        {line.quantity}
      </span>
    </li>
  );
}
