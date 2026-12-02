// The words of the catalogue screens. Terms follow docs/GLOSSARY.md.
import { pieceCount } from "@/lib/catalogue/costume-labels";

// The coaches' catalogue. The selected size and colour, when any, say what the
// count is about: with both, only the variants that match both are counted.
export function availableCountLabel(
  quantity: number,
  size: string | null,
  colourName: string | null = null,
) {
  const count = `${quantity} disponible${quantity > 1 ? "s" : ""}`;
  const matching = [
    ...(size === null ? [] : [size]),
    ...(colourName === null ? [] : [colourName.toLocaleLowerCase("fr")]),
  ];
  return matching.length === 0 ? count : `${count} en ${matching.join(", ")}`;
}

// The detail of one size: what can be booked, of what the club owns.
export function variantQuantityLabel(available: number, total: number) {
  return `${available} disponible${available > 1 ? "s" : ""} sur ${total}`;
}

// The admin screens.
const refusals = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Cet élément est introuvable.",
  "already-archived": "Cet élément est déjà archivé.",
  "already-active": "Cet élément n’est pas archivé.",
  "model-not-found": "Ce costume est introuvable.",
  "model-archived":
    "Ce costume est archivé. Restaurez-le pour ajouter une taille.",
  "color-unavailable": "Cette couleur n’est plus proposée. Rechargez la page.",
} as const;

export function refusalMessage(status: string) {
  return refusals[status as keyof typeof refusals] ?? refusals.failed;
}

// The colour admin screen. A colour is deactivated, never deleted.
export const colourRefusals = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Cette couleur est introuvable.",
  "already-deactivated": "Cette couleur est déjà désactivée.",
  "not-deactivated": "Cette couleur n’est pas désactivée.",
} as const;

export function colourRefusalMessage(status: keyof typeof colourRefusals) {
  return colourRefusals[status];
}

export function colourNameTakenMessage(deactivated: boolean) {
  return deactivated
    ? "Une couleur désactivée porte déjà ce nom. Réactivez-la pour la réutiliser."
    : "Une couleur porte déjà ce nom.";
}

export const colourCreatedMessage = "Couleur créée.";

export const colourUpdatedMessage = "Couleur enregistrée.";

export const colourDeactivatedMessage =
  "Couleur désactivée. Elle n’est plus proposée, mais les tailles qui l’ont la gardent.";

export const colourReactivatedMessage =
  "Couleur réactivée. Elle est de nouveau proposée dans les tailles et le filtre.";

export function notEnoughAvailableMessage(outQty: number) {
  return `Impossible : ${pieceCount(outQty)} en réservation. Le stock total ne peut pas descendre sous ${outQty}.`;
}

export function labelTakenMessage({
  archived,
  label,
}: {
  archived: boolean;
  label: string;
}) {
  return archived
    ? `La taille « ${label} » existe déjà mais elle est archivée. Restaurez-la pour la réutiliser.`
    : "Cette taille existe déjà pour ce costume.";
}

// A colour variant is named by its colours, so two of them cannot share them.
// An archived twin is offered to restore, as an archived size is.
export function colorsTakenMessage({
  archived,
  label,
}: {
  archived: boolean;
  label: string;
}) {
  return archived
    ? `La taille « ${label} » existe déjà mais elle est archivée. Restaurez-la pour la réutiliser.`
    : "Ces couleurs sont déjà celles d’une autre taille de ce costume.";
}

// The edit form has no restore button: the archived twin is restored from its
// own card, listed under « Tailles archivées ».
export function editColorsTakenMessage({
  archived,
  label,
}: {
  archived: boolean;
  label: string;
}) {
  return archived
    ? `La taille « ${label} » existe déjà mais elle est archivée. Restaurez-la depuis les tailles archivées.`
    : "Ces couleurs sont déjà celles d’une autre taille de ce costume.";
}

// The edit form has no restore button: the archived size is restored from its
// own card, listed under « Tailles archivées ».
export function editLabelTakenMessage({
  archived,
  label,
}: {
  archived: boolean;
  label: string;
}) {
  return archived
    ? `La taille « ${label} » existe déjà mais elle est archivée. Restaurez-la depuis les tailles archivées.`
    : "Cette taille existe déjà pour ce costume.";
}
