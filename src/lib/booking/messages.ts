// The words of the booking window screens. Terms follow docs/GLOSSARY.md.
import type {
  BookingWindowClosedResult,
  Refusal,
  SaveBookingWindowResult,
} from "@/lib/booking/action-results";
import type { BookingWindowStatus } from "@/lib/booking/booking-window";
import { formatDate, formatDateTime } from "@/lib/core/dates";
import type { StatusTone } from "@/lib/core/status-tones";

// The statuses a result can answer with, success ones included.
type ResultStatus<T> = T extends { status: infer Status extends string }
  ? Status
  : never;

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

// The short state label the home card shows above the sentence. The label
// always names the state in words, so its tone is never the only sign
// (docs/DECISIONS.md, 041).
export function bookingWindowStateLabel(state: BookingWindowStatus["state"]) {
  switch (state) {
    case "not-configured":
      return "Réservations fermées";
    case "not-open":
      return "Ouverture à venir";
    case "open":
      return "Réservations ouvertes";
    case "closed":
      return "Réservations fermées";
  }
}

// The dates of the period, under the sentence, so every state shows the dates
// its decision came from.
export function bookingWindowPeriodMessage(window: {
  opensAt: Date;
  closesAt: Date;
}) {
  return `Période de réservation : du ${formatDateTime(window.opensAt)} au ${formatDateTime(window.closesAt)}.`;
}

// A window an admin closed by hand is not closed by its dates: name the day so
// the two closed states read differently.
export function bookingWindowClosedByHandMessage(closedAt: Date) {
  return `Fermées par un gestionnaire le ${formatDateTime(closedAt)}.`;
}

// The short state a counter or a chip shows, and the pastel tone it takes
// (docs/DECISIONS.md, 041). The text always names the state, so the tone only
// helps tell the states apart.
export type BookingWindowChip = {
  label: string;
  tone: StatusTone;
};

export function bookingWindowChip(
  status: BookingWindowStatus,
): BookingWindowChip {
  switch (status.state) {
    case "not-configured":
      // The admin has to set the dates: this waits on someone.
      return { label: "Période à régler", tone: "warning" };
    case "not-open":
      return {
        label: `Ouverture le ${formatDate(status.window.opensAt)}`,
        tone: "information",
      };
    case "open":
      return { label: "Réservations ouvertes", tone: "success" };
    case "closed":
      return { label: "Réservations fermées", tone: "neutral" };
  }
}

// The same state in one word, for the meta of a list row where the chip's
// sentence would not fit.
export function bookingWindowShortLabel(status: BookingWindowStatus) {
  switch (status.state) {
    case "not-configured":
      return "À régler";
    case "not-open":
      return "À venir";
    case "open":
      return "Ouverte";
    case "closed":
      return "Fermée";
  }
}

// Every status the booking window actions answer when they did not do their
// work: the results minus their success statuses and the invalid-fields the
// form words itself. A refusal added to one of the results fails to compile
// until the Record below has its message (docs/lessons-learned.md, L26).
export type RefusalStatus =
  | Refusal["status"]
  | Exclude<ResultStatus<SaveBookingWindowResult>, "saved" | "invalid-fields">
  | Exclude<ResultStatus<BookingWindowClosedResult>, "closed" | "reopened">;

// The refusals of the booking window actions. The two access ones are normally
// handled by leaveWithoutAccess, which leaves the page: they are worded here
// so the Record stays complete anyway.
const refusals: Record<RefusalStatus, string> = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found":
    "La période de réservation n’est pas réglée. Enregistrez d’abord ses dates.",
  "signed-out": "Votre session a pris fin. Reconnectez-vous.",
  forbidden: "Vous n’avez plus accès à cette page.",
};

export function refusalMessage(status: RefusalStatus) {
  return refusals[status];
}

export const closingAfterOpeningMessage =
  "La fermeture doit être après l’ouverture.";
