// The words the reservation screens share: what the server renders (the list,
// the statuses) and what the screens answer (the refusals). Terms follow
// docs/GLOSSARY.md.
import type { ReservationStatus } from "@/generated/prisma/enums";

// The four statuses, as the life cycle table names them.
export const reservationStatusLabels: Record<ReservationStatus, string> = {
  RESERVED: "Réservé",
  CHECKED_OUT: "Sorti",
  RETURNED: "Rendu",
  CANCELLED: "Annulé",
};

// The refusals of the my-reservations actions.
const refusals = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Réservation introuvable. Rechargez la page.",
  "not-reserved": "Cette réservation n’est plus réservée. Rechargez la page.",
  "already-removed": "Cette ligne a déjà été retirée. Rechargez la page.",
} as const;

export function refusalMessage(status: string) {
  return refusals[status as keyof typeof refusals] ?? refusals.failed;
}
