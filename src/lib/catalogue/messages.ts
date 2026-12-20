// The words of the catalogue screens. Terms follow docs/GLOSSARY.md.
import type {
  CreateModelResult,
  CreateVariantResult,
  ModelArchiveResult,
  Refusal,
  StockByColourResult,
  UpdateModelResult,
  UpdateVariantResult,
  VariantArchiveResult,
} from "@/lib/catalogue/action-results";
import { pieceCount } from "@/lib/catalogue/article-labels";

// The statuses a result can answer with, success ones included.
type ResultStatus<T> = T extends { status: infer Status extends string }
  ? Status
  : never;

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

// Every status the catalogue actions answer when they did not do their work:
// the results minus their success statuses and the ones their form words
// itself (invalid-fields, size-taken, not-enough-available), plus the colour
// refusal the actions word as a field error before returning. A refusal added
// to one of the results fails to compile until the Record below has its
// message (docs/lessons-learned.md, L26).
export type RefusalStatus =
  | Refusal["status"]
  | "color-unavailable"
  | "category-unavailable"
  | Exclude<ResultStatus<CreateModelResult>, "created" | "invalid-fields">
  | Exclude<ResultStatus<UpdateModelResult>, "updated" | "invalid-fields">
  | Exclude<ResultStatus<ModelArchiveResult>, "archived" | "restored">
  | Exclude<
      ResultStatus<CreateVariantResult>,
      "created" | "invalid-fields" | "size-taken"
    >
  | Exclude<
      ResultStatus<UpdateVariantResult>,
      "updated" | "invalid-fields" | "size-taken" | "not-enough-available"
    >
  | Exclude<ResultStatus<VariantArchiveResult>, "archived" | "restored">
  | Exclude<
      ResultStatus<StockByColourResult>,
      "converted" | "stock-out" | "not-enough-available"
    >;
// The refusals of the catalogue actions. The two access ones are normally
// handled by leaveWithoutAccess, which leaves the page: they are worded here
// so the Record stays complete anyway.
const refusals: Record<RefusalStatus, string> = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Cet élément est introuvable.",
  "already-archived": "Cet élément est déjà archivé.",
  "already-active": "Cet élément n’est pas archivé.",
  "model-not-found": "Cet article est introuvable.",
  "model-archived":
    "Cet article est archivé. Restaurez-le pour ajouter une taille.",
  "color-unavailable": "Cette couleur n’est plus proposée. Rechargez la page.",
  "category-unavailable":
    "Cette catégorie n’est plus proposée. Rechargez la page.",
  "colour-required":
    "Cette taille doit avoir une couleur : l’article compte son stock par couleur.",
  "colour-not-allowed":
    "Cet article ne compte pas son stock par couleur : la taille n’a pas de couleur.",
  "colour-not-of-article": "Cette couleur n’est pas une couleur de l’article.",
  "colour-in-use":
    "Une taille compte son stock dans cette couleur : retirez d’abord la taille.",
  "already-set": "Le mode de stock de cet article a changé. Rechargez la page.",
  "no-colour":
    "Choisissez d’abord au moins une couleur pour l’article, puis enregistrez-le.",
  "sizes-changed": "Les tailles de l’article ont changé. Rechargez la page.",
  "signed-out": "Votre session a pris fin. Reconnectez-vous.",
  forbidden: "Vous n’avez plus accès à cette page.",
};

export function refusalMessage(status: RefusalStatus) {
  return refusals[status];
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
  "Couleur désactivée. Elle n’est plus proposée, mais les articles qui l’ont la gardent.";

export const colourReactivatedMessage =
  "Couleur réactivée. Elle est de nouveau proposée dans les articles et le filtre.";

// The category admin screen. A category is deactivated, never deleted.
export const categoryRefusals = {
  invalid: "La demande n’est pas valable. Rechargez la page.",
  failed: "L’opération a échoué. Réessayez.",
  "not-found": "Cette catégorie est introuvable.",
  "already-deactivated": "Cette catégorie est déjà désactivée.",
  "not-deactivated": "Cette catégorie n’est pas désactivée.",
  "first-category": "C’est déjà la première catégorie.",
  "last-category": "C’est déjà la dernière catégorie.",
} as const;

export function categoryRefusalMessage(status: keyof typeof categoryRefusals) {
  return categoryRefusals[status];
}

export function categoryNameTakenMessage(deactivated: boolean) {
  return deactivated
    ? "Une catégorie désactivée porte déjà ce nom. Réactivez-la pour la réutiliser."
    : "Une catégorie porte déjà ce nom.";
}

export const categoryCreatedMessage = "Catégorie créée.";

export const categoryUpdatedMessage = "Catégorie enregistrée.";

export const categoryDeactivatedMessage =
  "Catégorie désactivée. Elle n’est plus proposée, mais les articles qui l’ont la gardent.";

export const categoryReactivatedMessage =
  "Catégorie réactivée. Elle est de nouveau proposée dans les articles et les filtres.";

export const categoryMovedMessage = "Catégorie déplacée.";

export function notEnoughAvailableMessage(outQty: number) {
  return `Impossible : ${pieceCount(outQty)} en réservation. Le stock total ne peut pas descendre sous ${outQty}.`;
}

// Counting by colour, or no longer, needs nothing reserved or checked out
// (docs/DECISIONS.md, 080).
export function stockOutMessage(outQty: number) {
  return `Impossible de changer le mode de stock : ${pieceCount(outQty)} en réservation ou en prêt. Attendez leur retour.`;
}

export const stockByColourOnMessage =
  "Le stock est maintenant compté par couleur.";

export const stockByColourOffMessage =
  "Le stock n’est plus compté par couleur.";

export function labelTakenMessage({
  archived,
  label,
}: {
  archived: boolean;
  label: string;
}) {
  return archived
    ? `La taille « ${label} » existe déjà mais elle est archivée. Restaurez-la pour la réutiliser.`
    : "Cette taille existe déjà pour cet article.";
}

// The edit form has no restore button: the archived size is restored from its
// own card, shown when the status filter lists the archived sizes.
export function editLabelTakenMessage({
  archived,
  label,
}: {
  archived: boolean;
  label: string;
}) {
  return archived
    ? `La taille « ${label} » existe déjà mais elle est archivée. Restaurez-la depuis la liste des tailles en choisissant le statut « Archivées ».`
    : "Cette taille existe déjà pour cet article.";
}
