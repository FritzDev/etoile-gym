// What `pnpm db:seed` inserts: the 15 costumes of the UX mock
// (docs/design/costumes/) and three invented coaches. seed-data.test.ts compares
// the costumes with the mock. Nothing here is imported from docs/.
// Also loaded by scripts run with Node: relative imports, with their extension.
import type { Category, SizeType } from "../../generated/prisma/enums.ts";

// The ids are fixed: they are how a second run recognises a row. They come from
// the numbers below, so add new numbers and never renumber or reuse one.
const seedId = (group: "8001" | "8002" | "8003", number: number) =>
  `5eed0000-0000-7000-${group}-${String(number).padStart(12, "0")}`;

type Size = [number: number, label: string, totalQty: number];

function costume(
  number: number,
  name: string,
  category: Category,
  sizeType: SizeType,
  sizes: Size[],
) {
  return {
    id: seedId("8001", number),
    name,
    category,
    variants: sizes.map(([size, label, totalQty], sortOrder) => ({
      id: seedId("8002", number * 100 + size),
      label,
      sizeType,
      sortOrder,
      totalQty,
    })),
  };
}

export const seedCostumes = [
  costume(1, "Tutus rouges", "BOTTOM", "ONE_SIZE", [[1, "TU 4-5 ans", 29]]),
  costume(2, "Tutus blancs", "BOTTOM", "ONE_SIZE", [[1, "TU 4-5 ans", 22]]),
  costume(3, "Paréos indiens", "BOTTOM", "COLOR", [
    [1, "orange", 2],
    [2, "violet", 6],
    [3, "jaune", 3],
    [4, "rouge", 2],
    [5, "bleu marine", 2],
  ]),
  costume(4, "Jupes dorées", "BOTTOM", "AGE", [
    [1, "6 ans", 12],
    [2, "7 ans", 13],
  ]),
  costume(5, "Jupes blanches transparentes", "BOTTOM", "LETTER", [
    [1, "S", 8],
    [2, "M", 5],
    [3, "L", 3],
  ]),
  costume(6, "Pantalons argentés", "BOTTOM", "AGE", [[1, "7 ans", 24]]),
  costume(7, "Pantalons kaki", "BOTTOM", "AGE", [
    [1, "8 ans", 5],
    [2, "10 ans", 3],
    [3, "12 ans", 5],
  ]),
  costume(8, "Cache-cœur noir paillettes", "TOP", "LETTER", [
    [1, "S", 2],
    [2, "M", 7],
    [3, "L", 2],
  ]),
  costume(9, "Chemises léopard", "TOP", "AGE", [
    [1, "6 ans", 5],
    [2, "7 ans", 5],
  ]),
  costume(10, "Crop top rose froufrou", "TOP", "AGE", [
    [1, "5 ans", 4],
    [2, "6 ans", 8],
    [3, "7 ans", 14],
  ]),
  costume(11, "Débardeurs rouges", "TOP", "LETTER", [
    [1, "XS", 9],
    [2, "S", 10],
    [3, "M", 2],
  ]),
  costume(12, "T-shirt or", "TOP", "NUMBER", [
    [1, "34", 3],
    [2, "36", 5],
  ]),
  costume(13, "Robes jaunes", "DRESS_JUMPSUIT", "AGE", [
    [1, "7 ans", 4],
    [2, "8 ans", 4],
    [3, "9 ans", 2],
    [4, "10 ans", 2],
  ]),
  costume(14, "Combinaisons léopard", "DRESS_JUMPSUIT", "AGE", [
    [1, "7 ans", 13],
  ]),
  costume(15, "Costume velours rouge", "DRESS_JUMPSUIT", "LETTER", [
    [1, "2XL", 1],
  ]),
];

// Coaches only, waiting for activation: no password, no link and no admin, so
// `pnpm admin:create` still creates the first admin.
export const seedCoaches = [
  { number: 1, name: "Camille Exemple", email: "coach.camille@example.com" },
  { number: 2, name: "Noa Exemple", email: "coach.noa@example.com" },
  { number: 3, name: "Alex Exemple", email: "coach.alex@example.com" },
].map(({ number, ...coach }) => ({
  id: seedId("8003", number),
  ...coach,
  role: "COACH" as const,
}));
