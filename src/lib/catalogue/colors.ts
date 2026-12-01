// The fixed list of a variant's colours (docs/DECISIONS.md, 033). The code and
// the database use the English values; the screens show the French labels.
// Terms follow docs/GLOSSARY.md.
import type { Color } from "@/generated/prisma/enums";

export const colorLabels: Record<Color, string> = {
  BLACK: "Noir",
  WHITE: "Blanc",
  GREY: "Gris",
  SILVER: "Argenté",
  GOLD: "Doré",
  BEIGE: "Beige",
  BROWN: "Marron",
  RED: "Rouge",
  PINK: "Rose",
  ORANGE: "Orange",
  YELLOW: "Jaune",
  GREEN: "Vert",
  KHAKI: "Kaki",
  BLUE: "Bleu",
  NAVY: "Bleu marine",
  PURPLE: "Violet",
  MULTICOLOUR: "Multicolore",
};

// The order the filter offers, which is also the order a variant shows.
export const colors = [
  "BLACK",
  "WHITE",
  "GREY",
  "SILVER",
  "GOLD",
  "BEIGE",
  "BROWN",
  "RED",
  "PINK",
  "ORANGE",
  "YELLOW",
  "GREEN",
  "KHAKI",
  "BLUE",
  "NAVY",
  "PURPLE",
  "MULTICOLOUR",
] as const satisfies readonly Color[];

// The list's order, whatever order the rows came back in.
export function sortColors(values: readonly Color[]) {
  return colors.filter((color) => values.includes(color));
}

// Two variants have the same colours whatever the order they were read in.
export function sameColors(a: readonly Color[], b: readonly Color[]) {
  return a.length === b.length && a.every((color) => b.includes(color));
}
