// The words of the catalogue screens. Terms follow docs/GLOSSARY.md. The labels
// are shared with the coaches' catalogue: src/lib/costume-labels.ts.
import {
  categories,
  categoryLabels,
  pieceCount,
  sizeTypeLabels,
  sizeTypes,
} from "@/lib/costume-labels";

export { categories, categoryLabels, pieceCount, sizeTypeLabels, sizeTypes };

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
