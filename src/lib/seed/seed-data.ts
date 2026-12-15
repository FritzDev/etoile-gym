// What `pnpm db:seed` inserts: the 15 costumes of the UX mock
// (docs/design/costumes/), three invented coaches and the teams they book for.
// seed-data.test.ts compares the costumes with the mock. Nothing here is
// imported from docs/.
// Also loaded by scripts run with Node: relative imports, with their extension.
import type { SizeType } from "../../generated/prisma/enums.ts";
import {
  type StartingCategoryKey,
  startingCategoryIds,
} from "../catalogue/categories.ts";
import type { StartingColourKey } from "../catalogue/colors.ts";

// The ids are fixed: they are how a second run recognises a row. They come from
// the numbers below, so add new numbers and never renumber or reuse one.
const seedId = (group: "8001" | "8002" | "8003" | "8004", number: number) =>
  `5eed0000-0000-7000-${group}-${String(number).padStart(12, "0")}`;

// The colours of a costume model, named by the key of the 17 starting colours.
// The seed links them to the rows the migration creates; it creates no colour
// (docs/DECISIONS.md, 036). A costume whose colour is only in its name still
// gets it here, so that the colour filter finds it. A variant's size is a value
// of the fixed list of its type (decision 035); colours belong to the model
// (decision 045). A costume's category is a row admins keep: the seed links it
// to one of the rows the migration creates and creates no category
// (docs/DECISIONS.md, 067).
type Size = [number: number, sizeValue: string, totalQty: number];

function costume(
  number: number,
  name: string,
  category: StartingCategoryKey,
  sizeType: SizeType,
  colours: StartingColourKey[],
  sizes: Size[],
) {
  return {
    id: seedId("8001", number),
    name,
    categoryId: startingCategoryIds[category],
    colours,
    variants: sizes.map(([size, sizeValue, totalQty], sortOrder) => ({
      id: seedId("8002", number * 100 + size),
      sizeValue,
      sizeType,
      sortOrder,
      totalQty,
    })),
  };
}

export const seedCostumes = [
  costume(1, "Tutus rouges", "BOTTOM", "ONE_SIZE", ["RED"], [[1, "CHILD", 29]]),
  costume(
    2,
    "Tutus blancs",
    "BOTTOM",
    "ONE_SIZE",
    ["WHITE"],
    [[1, "CHILD", 22]],
  ),
  // The mock gives this costume five colour "sizes"; colours now belong to the
  // model and stock is counted per size, so it has one child size and all five
  // colours.
  costume(
    3,
    "Paréos indiens",
    "BOTTOM",
    "ONE_SIZE",
    ["ORANGE", "PURPLE", "YELLOW", "RED", "NAVY"],
    [[1, "CHILD", 15]],
  ),
  costume(
    4,
    "Jupes dorées",
    "BOTTOM",
    "AGE",
    ["GOLD"],
    [
      [1, "6", 12],
      [2, "7", 13],
    ],
  ),
  costume(
    5,
    "Jupes blanches transparentes",
    "BOTTOM",
    "LETTER",
    ["WHITE"],
    [
      [1, "S", 8],
      [2, "M", 5],
      [3, "L", 3],
    ],
  ),
  costume(6, "Pantalons argentés", "BOTTOM", "AGE", ["SILVER"], [[1, "7", 24]]),
  costume(
    7,
    "Pantalons kaki",
    "BOTTOM",
    "AGE",
    ["KHAKI"],
    [
      [1, "8", 5],
      [2, "10", 3],
      [3, "12", 5],
    ],
  ),
  costume(
    8,
    "Cache-cœur noir paillettes",
    "TOP",
    "LETTER",
    ["BLACK"],
    [
      [1, "S", 2],
      [2, "M", 7],
      [3, "L", 2],
    ],
  ),
  costume(
    9,
    "Chemises léopard",
    "TOP",
    "AGE",
    ["BROWN"],
    [
      [1, "6", 5],
      [2, "7", 5],
    ],
  ),
  costume(
    10,
    "Crop top rose froufrou",
    "TOP",
    "AGE",
    ["PINK"],
    [
      [1, "5", 4],
      [2, "6", 8],
      [3, "7", 14],
    ],
  ),
  costume(
    11,
    "Débardeurs rouges",
    "TOP",
    "LETTER",
    ["RED"],
    [
      [1, "XS", 9],
      [2, "S", 10],
      [3, "M", 2],
    ],
  ),
  costume(
    12,
    "T-shirt or",
    "TOP",
    "NUMBER",
    ["GOLD"],
    [
      [1, "34", 3],
      [2, "36", 5],
    ],
  ),
  costume(
    13,
    "Robes jaunes",
    "DRESS_JUMPSUIT",
    "AGE",
    ["YELLOW"],
    [
      [1, "7", 4],
      [2, "8", 4],
      [3, "9", 2],
      [4, "10", 2],
    ],
  ),
  costume(
    14,
    "Combinaisons léopard",
    "DRESS_JUMPSUIT",
    "AGE",
    ["BROWN"],
    [[1, "7", 13]],
  ),
  costume(
    15,
    "Costume velours rouge",
    "DRESS_JUMPSUIT",
    "LETTER",
    ["RED"],
    [[1, "2XL", 1]],
  ),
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
