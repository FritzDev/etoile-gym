import { cn } from "cn";
import type { ReservationStatus } from "@/generated/prisma/enums";
import { reservationStatusLabels } from "@/lib/reservations/messages";

const statusStyles: Record<ReservationStatus, string> = {
  RESERVED: "bg-secondary text-secondary-foreground",
  CHECKED_OUT: "border border-brand text-foreground",
  RETURNED: "border bg-muted text-muted-foreground",
  CANCELLED: "border bg-muted text-muted-foreground",
};

// The status of a reservation, as the coach's list and the admin screens show
// it.
export function ReservationStatusBadge({
  status,
}: {
  status: ReservationStatus;
}) {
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
