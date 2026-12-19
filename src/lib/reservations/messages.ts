// The words the reservation screens share: what the server renders (the list,
// the statuses) and what the screens answer (the refusals). Terms follow
// docs/GLOSSARY.md.
import type { ReservationStatus } from "@/generated/prisma/enums";
import type {
  CancelReservationResult,
  CheckOutReservationResult,
} from "@/lib/reservations/admin-reservations";
import type {
  CancelMyReservationResult,
  ChangeMyLineResult,
  RemoveMyLineResult,
} from "@/lib/reservations/my-reservations";
import type { RecordReturnResult } from "@/lib/reservations/returns";

// The four statuses, as the life cycle table names them.
export const reservationStatusLabels: Record<ReservationStatus, string> = {
  RESERVED: "Réservé",
  CHECKED_OUT: "Sorti",
  RETURNED: "Rendu",
  CANCELLED: "Annulé",
};

// Every status the reservation actions answer when they did not do their
// work: the engines' refusals (the results minus their success statuses),
// plus the ones the Server Actions add before the engine runs. A refusal
// added to one of the results reaches a call site that this union does not
// cover, and the Record below fails to compile until the message is worded
// (docs/lessons-learned.md, L26).
export type RefusalStatus =
  | "signed-out"
  | "forbidden"
  | "invalid"
  | "failed"
  | Exclude<CancelMyReservationResult, { status: "cancelled" }>["status"]
  | Exclude<RemoveMyLineResult, { status: "removed" }>["status"]
  // A change that changes nothing is not a refusal: "unchanged" is left out.
  | Exclude<
      ChangeMyLineResult,
      { status: "changed" } | { status: "unchanged" }
    >["status"]
  | Exclude<CheckOutReservationResult, { status: "checked-out" }>["status"]
  | Exclude<CancelReservationResult, { status: "cancelled" }>["status"]
  | Exclude<RecordReturnResult, { status: "returned" }>["status"];

// The refusals of the reservation actions. The two access ones are normally
// handled by leaveWithoutAccess, which leaves the page: they are worded here
// so the Record stays complete anyway.
const refusals: Record<RefusalStatus, string> = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Réservation introuvable. Rechargez la page.",
  "not-reserved": "Cette réservation n’est plus réservée. Rechargez la page.",
  stale: "Cette réservation a été modifiée entre-temps. Rechargez la page.",
  "not-checked-out":
    "Cette réservation n’est plus marquée sortie. Rechargez la page.",
  "invalid-lines":
    "Le formulaire ne correspond plus à cette réservation. Rechargez la page.",
  "already-removed": "Cette ligne a déjà été retirée. Rechargez la page.",
  "line-not-found":
    "Cette ligne n’est pas dans cette réservation. Rechargez la page.",
  // The refusals of raising a line's quantity: each says which of the
  // confirmation's checks failed (docs/DECISIONS.md, 062).
  "window-closed":
    "La période de réservation est fermée : la quantité ne peut plus être augmentée.",
  "team-unavailable":
    "Votre compte n’est plus rattaché à cette équipe, ou elle est désactivée.",
  archived:
    "Cet article est archivé : sa quantité ne peut plus être augmentée.",
  short: "Il n’y a pas assez de stock disponible pour cette taille.",
  "signed-out": "Votre session a pris fin. Reconnectez-vous.",
  forbidden: "Vous n’avez plus accès à cette page.",
};

export function refusalMessage(status: RefusalStatus) {
  return refusals[status];
}
