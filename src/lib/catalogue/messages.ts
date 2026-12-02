// The words of the catalogue screens. Terms follow docs/GLOSSARY.md.
import type { Color } from "@/generated/prisma/enums";
import { colorLabels } from "@/lib/catalogue/colors";
import { pieceCount } from "@/lib/catalogue/costume-labels";

// The coaches' catalogue. The selected size and colour, when any, say what the
// count is about: with both, only the variants that match both are counted.
export function availableCountLabel(
  quantity: number,
  size: string | null,
  color: Color | null = null,
) {
  const count = `${quantity} disponible${quantity > 1 ? "s" : ""}`;
  const matching = [
    ...(size === null ? [] : [size]),
    ...(color === null ? [] : [colorLabels[color].toLocaleLowerCase("fr")]),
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
} as const;

export function refusalMessage(status: string) {
  return refusals[status as keyof typeof refusals] ?? refusals.failed;
}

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
