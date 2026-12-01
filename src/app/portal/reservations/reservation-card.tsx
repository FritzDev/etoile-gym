import { cn } from "cn";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { ReservationStatus } from "@/generated/prisma/enums";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import { reservationStatusLabels } from "@/lib/reservations/messages";
import type { MyReservation } from "@/lib/reservations/my-reservations";
import { ReservationActions } from "./reservation-actions";

const statusStyles: Record<ReservationStatus, string> = {
  RESERVED: "bg-secondary text-secondary-foreground",
  CHECKED_OUT: "border border-brand text-foreground",
  RETURNED: "border bg-muted text-muted-foreground",
  CANCELLED: "border bg-muted text-muted-foreground",
};

function StatusBadge({ status }: { status: ReservationStatus }) {
  return (
    <span
      className={cn(
        "inline-block shrink-0 rounded-full px-2.5 py-0.5 text-sm font-medium",
        statusStyles[status],
      )}
    >
      {reservationStatusLabels[status]}
    </span>
  );
}

// One reservation of the signed-in coach, with every line it ever had: a
// removed line and a cancelled reservation stay in the history
// (docs/DECISIONS.md, 010 and 028).
export function ReservationCard({
  reservation,
}: {
  reservation: MyReservation;
}) {
  const openLines = reservation.lines.filter((line) => line.removedAt === null);

  return (
    <Card data-reservation={reservation.id} data-status={reservation.status}>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-heading text-base font-semibold break-words text-primary">
            {reservation.teamName}
          </h2>
          <StatusBadge status={reservation.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          Réservée le {formatDateTime(reservation.createdAt)}
          {reservation.status === "CANCELLED" && reservation.cancelledAt
            ? `, annulée le ${formatDateTime(reservation.cancelledAt)}`
            : null}
        </p>
      </CardHeader>
      <CardContent className="grid gap-3">
        <ul className="grid gap-2">
          {reservation.lines.map((line) => (
            <li
              key={line.id}
              data-line={line.id}
              data-removed={line.removedAt ? "true" : undefined}
              className={cn(
                "grid gap-1 rounded-lg border p-2",
                line.removedAt !== null &&
                  "bg-muted text-muted-foreground line-through",
              )}
            >
              <span className="font-medium break-words">
                {line.costumeModelName} — taille {line.label}
              </span>
              <span className="text-sm">
                {pieceCount(line.quantity)}
                {line.removedAt
                  ? `, retirée le ${formatDateTime(line.removedAt)}`
                  : null}
              </span>
            </li>
          ))}
        </ul>
        {reservation.status === "RESERVED" ? (
          <ReservationActions
            reservationId={reservation.id}
            teamName={reservation.teamName}
            openLines={openLines.map(({ id, costumeModelName, label }) => ({
              id,
              costumeModelName,
              label,
            }))}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
