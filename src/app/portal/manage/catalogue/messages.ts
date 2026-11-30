// The words of the catalogue screens. Terms follow docs/GLOSSARY.md.
import type { Category, SizeType } from "@/generated/prisma/enums";

export const categoryLabels: Record<Category, string> = {
  BOTTOM: "Bas",
  TOP: "Hauts",
  DRESS_JUMPSUIT: "Robes & combis",
};

export const categories = Object.keys(categoryLabels) as Category[];

export const sizeTypeLabels: Record<SizeType, string> = {
  AGE: "Âge",
  LETTER: "Lettre",
  NUMBER: "Numéro",
  ONE_SIZE: "Taille unique (TU)",
  CUSTOM: "Sur mesure",
  COLOR: "Couleur",
};

export const sizeTypes = Object.keys(sizeTypeLabels) as SizeType[];

export function pieceCount(quantity: number) {
  return `${quantity} pièce${quantity > 1 ? "s" : ""}`;
}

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
  return `Impossible : ${pieceCount(
    outQty,
  )} en réservation. Le stock total ne peut pas descendre sous ${outQty}.`;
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
