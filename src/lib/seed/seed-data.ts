// What `pnpm db:seed` inserts: the 15 costumes of the UX mock
// (docs/design/costumes/), three invented coaches and the teams they book for.
// seed-data.test.ts compares the costumes with the mock. Nothing here is
// imported from docs/.
// Also loaded by scripts run with Node: relative imports, with their extension.
import type {
  Category,
  Color,
  SizeType,
} from "../../generated/prisma/enums.ts";

// The ids are fixed: they are how a second run recognises a row. They come from
// the numbers below, so add new numbers and never renumber or reuse one.
const seedId = (group: "8001" | "8002" | "8003" | "8004", number: number) =>
  `5eed0000-0000-7000-${group}-${String(number).padStart(12, "0")}`;

// The colours of a variant, from the fixed list. A costume whose colour is only
// in its name still gets it here, so that the colour filter finds it.
type Size = [number: number, label: string, totalQty: number, colors: Color[]];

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
    variants: sizes.map(([size, label, totalQty, colors], sortOrder) => ({
      id: seedId("8002", number * 100 + size),
      label,
      sizeType,
      sortOrder,
      totalQty,
      colors,
    })),
  };
}

export const seedCostumes = [
  costume(1, "Tutus rouges", "BOTTOM", "ONE_SIZE", [
    [1, "TU 4-5 ans", 29, ["RED"]],
  ]),
  costume(2, "Tutus blancs", "BOTTOM", "ONE_SIZE", [
    [1, "TU 4-5 ans", 22, ["WHITE"]],
  ]),
  costume(3, "Paréos indiens", "BOTTOM", "COLOR", [
    [1, "orange", 2, ["ORANGE"]],
    [2, "violet", 6, ["PURPLE"]],
    [3, "jaune", 3, ["YELLOW"]],
    [4, "rouge", 2, ["RED"]],
    [5, "bleu marine", 2, ["NAVY"]],
  ]),
  costume(4, "Jupes dorées", "BOTTOM", "AGE", [
    [1, "6 ans", 12, ["GOLD"]],
    [2, "7 ans", 13, ["GOLD"]],
  ]),
  costume(5, "Jupes blanches transparentes", "BOTTOM", "LETTER", [
    [1, "S", 8, ["WHITE"]],
    [2, "M", 5, ["WHITE"]],
    [3, "L", 3, ["WHITE"]],
  ]),
  costume(6, "Pantalons argentés", "BOTTOM", "AGE", [
    [1, "7 ans", 24, ["SILVER"]],
  ]),
  costume(7, "Pantalons kaki", "BOTTOM", "AGE", [
    [1, "8 ans", 5, ["KHAKI"]],
    [2, "10 ans", 3, ["KHAKI"]],
    [3, "12 ans", 5, ["KHAKI"]],
  ]),
  costume(8, "Cache-cœur noir paillettes", "TOP", "LETTER", [
    [1, "S", 2, ["BLACK"]],
    [2, "M", 7, ["BLACK"]],
    [3, "L", 2, ["BLACK"]],
  ]),
  costume(9, "Chemises léopard", "TOP", "AGE", [
    [1, "6 ans", 5, ["BROWN"]],
    [2, "7 ans", 5, ["BROWN"]],
  ]),
  costume(10, "Crop top rose froufrou", "TOP", "AGE", [
    [1, "5 ans", 4, ["PINK"]],
    [2, "6 ans", 8, ["PINK"]],
    [3, "7 ans", 14, ["PINK"]],
  ]),
  costume(11, "Débardeurs rouges", "TOP", "LETTER", [
    [1, "XS", 9, ["RED"]],
    [2, "S", 10, ["RED"]],
    [3, "M", 2, ["RED"]],
  ]),
  costume(12, "T-shirt or", "TOP", "NUMBER", [
    [1, "34", 3, ["GOLD"]],
    [2, "36", 5, ["GOLD"]],
  ]),
  costume(13, "Robes jaunes", "DRESS_JUMPSUIT", "AGE", [
    [1, "7 ans", 4, ["YELLOW"]],
    [2, "8 ans", 4, ["YELLOW"]],
    [3, "9 ans", 2, ["YELLOW"]],
    [4, "10 ans", 2, ["YELLOW"]],
  ]),
  costume(14, "Combinaisons léopard", "DRESS_JUMPSUIT", "AGE", [
    [1, "7 ans", 13, ["BROWN"]],
  ]),
  costume(15, "Costume velours rouge", "DRESS_JUMPSUIT", "LETTER", [
    [1, "2XL", 1, ["RED"]],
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

// The teams the example coaches book for: one team shared by two coaches, and
// one coach with several teams (docs/DECISIONS.md, 034). Names follow the club's
// age groups; none is a real member.
export const seedTeams = [
  {
    id: seedId("8004", 1),
    name: "Poussines",
    coachIds: [seedId("8003", 1), seedId("8003", 2)],
  },
  {
    id: seedId("8004", 2),
    name: "Benjamins",
    coachIds: [seedId("8003", 1)],
  },
  {
    id: seedId("8004", 3),
    name: "Minimes",
    coachIds: [seedId("8003", 3)],
  },
];
