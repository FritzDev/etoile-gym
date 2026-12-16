// The French words shared by the catalogue screens. Terms follow
// docs/GLOSSARY.md: one word per thing, never a synonym. A category's name and
// symbol come from its row, never from here (docs/DECISIONS.md, 067).
import type { SizeType } from "@/generated/prisma/enums";

export const sizeTypeLabels: Record<SizeType, string> = {
  AGE: "Âge",
  LETTER: "Lettre",
  NUMBER: "Numéro",
  ONE_SIZE: "Taille unique (TU)",
  CUSTOM: "Sur mesure",
  NONE: "Sans taille",
};

export const sizeTypes = Object.keys(sizeTypeLabels) as SizeType[];

export function pieceCount(quantity: number) {
  return `${quantity} pièce${quantity > 1 ? "s" : ""}`;
}
