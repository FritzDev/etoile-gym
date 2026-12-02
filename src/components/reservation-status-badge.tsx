import { StatusBadge } from "@/components/status-badge";
import type { ReservationStatus } from "@/generated/prisma/enums";
import { reservationStatusTones } from "@/lib/core/status-tones";
import { reservationStatusLabels } from "@/lib/reservations/messages";

// The status of a reservation, as the coach's list and the admin screens show
// it.
export function ReservationStatusBadge({
  status,
}: {
  status: ReservationStatus;
}) {
  return (
    <StatusBadge tone={reservationStatusTones[status]}>
      {reservationStatusLabels[status]}
    </StatusBadge>
  );
}
