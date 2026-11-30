// The words of the booking window screens. Terms follow docs/GLOSSARY.md.
import type { BookingWindowStatus } from "@/lib/booking/booking-window";
import { formatDateTime } from "@/lib/core/dates";

// What every signed-in account reads about new reservations.
export function bookingWindowStatusMessage(status: BookingWindowStatus) {
  switch (status.state) {
    case "not-configured":
      return "Les réservations ne sont pas encore ouvertes.";
    case "not-open":
      return `Les réservations ouvrent le ${formatDateTime(status.window.opensAt)}.`;
    case "open":
      return `Les réservations sont ouvertes jusqu’au ${formatDateTime(status.window.closesAt)}.`;
    case "closed":
      return "Les réservations sont fermées.";
  }
}

// The admin screens.
const refusals = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found":
    "La période de réservation n’est pas réglée. Enregistrez d’abord ses dates.",
} as const;

export function refusalMessage(status: string) {
  return refusals[status as keyof typeof refusals] ?? refusals.failed;
}

export const closingAfterOpeningMessage =
  "La fermeture doit être après l’ouverture.";
