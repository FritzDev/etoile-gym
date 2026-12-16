// What an admin can still do with a reservation, and which of its lines count:
// pure helpers shared by the list (a client component) and the handout screen
// (a server one), so a row's action label and the detail it opens cannot
// disagree (docs/lessons-learned.md, L41).
import type { ReservationStatus } from "@/generated/prisma/enums";

// A line the coach removed before the handout stays in the history but is
// nothing to give or get back (docs/DECISIONS.md, 010).
export function openReservationLines<T extends { removedAt: Date | null }>(
  lines: T[],
): T[] {
  return lines.filter((line) => line.removedAt === null);
}

export type AdminReservationAction = "check-out" | "return" | "view";

// The next thing the admin does with a reservation: hand it out, record its
// return (which needs a line still open), or only look at it.
export function nextAdminReservationAction(reservation: {
  status: ReservationStatus;
  lines: { removedAt: Date | null }[];
}): AdminReservationAction {
  if (reservation.status === "RESERVED") {
    return "check-out";
  }
  if (
    reservation.status === "CHECKED_OUT" &&
    openReservationLines(reservation.lines).length > 0
  ) {
    return "return";
  }
  return "view";
}

const actionLabels: Record<AdminReservationAction, string> = {
  "check-out": "Marquer sorti",
  return: "Enregistrer le retour",
  view: "Voir",
};

export function reservationActionLabel(reservation: {
  status: ReservationStatus;
  lines: { removedAt: Date | null }[];
}) {
  return actionLabels[nextAdminReservationAction(reservation)];
}
