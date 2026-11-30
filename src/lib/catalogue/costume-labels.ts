// The French words shared by the catalogue screens. Terms follow
// docs/GLOSSARY.md: one word per thing, never a synonym.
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
