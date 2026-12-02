// The colours (« Couleurs ») admins keep (docs/DECISIONS.md, 036). Their French
// name, swatch and order live in the database; this module only holds the 17
// colours the migration starts with, and the helpers every screen shares.
// Terms follow docs/GLOSSARY.md.

// What a screen needs to show a colour: its name is always written next to the
// swatch (docs/DECISIONS.md, 022).
export type ColourOption = {
  id: string;
  name: string;
  hex: string;
  sortOrder: number;
};

// A colour as a variant carries it: a deactivated colour stays on the variant
// that has it and is still shown there.
export type ColourRef = ColourOption & { active: boolean };

// The French names and the order are the ones of the fixed list 033 replaced.
const startingColourDefinitions = [
  { key: "BLACK", name: "Noir", hex: "#000000" },
  { key: "WHITE", name: "Blanc", hex: "#ffffff" },
  { key: "GREY", name: "Gris", hex: "#808080" },
  { key: "SILVER", name: "Argenté", hex: "#c0c0c0" },
  { key: "GOLD", name: "Doré", hex: "#d4af37" },
  { key: "BEIGE", name: "Beige", hex: "#f5f5dc" },
  { key: "BROWN", name: "Marron", hex: "#8b4513" },
  { key: "RED", name: "Rouge", hex: "#e30613" },
  { key: "PINK", name: "Rose", hex: "#ff69b4" },
  { key: "ORANGE", name: "Orange", hex: "#ff7f00" },
  { key: "YELLOW", name: "Jaune", hex: "#ffd700" },
  { key: "GREEN", name: "Vert", hex: "#008000" },
  { key: "KHAKI", name: "Kaki", hex: "#c3b091" },
  { key: "BLUE", name: "Bleu", hex: "#0000ff" },
  { key: "NAVY", name: "Bleu marine", hex: "#032038" },
  { key: "PURPLE", name: "Violet", hex: "#800080" },
  { key: "MULTICOLOUR", name: "Multicolore", hex: "#6b7280" },
] as const;

export type StartingColourKey =
  (typeof startingColourDefinitions)[number]["key"];

// The fixed ids of the 17 colours the migration inserts. A seed only links its
// variants to them; it never creates a colour. The migration repeats these
// ids, names, swatches and order in SQL, and a test keeps the two in step.
const startingColourId = (number: number) =>
  `c0100000-0000-7000-8000-${String(number).padStart(12, "0")}`;

export const startingColours: readonly (ColourOption & {
  key: StartingColourKey;
})[] = startingColourDefinitions.map((colour, sortOrder) => ({
  ...colour,
  id: startingColourId(sortOrder + 1),
  sortOrder,
}));

export const startingColourIds = Object.fromEntries(
  startingColours.map(({ key, id }) => [key, id]),
) as Record<StartingColourKey, string>;

// The order of the list, whatever order the rows came back in. Two colours may
// share an order: the name then decides, so the screens stay stable.
export function compareColours(
  a: { id: string; name: string; sortOrder: number },
  b: { id: string; name: string; sortOrder: number },
) {
  return (
    a.sortOrder - b.sortOrder ||
    a.name.localeCompare(b.name, "fr") ||
    a.id.localeCompare(b.id)
  );
}

export function sortColours<
  T extends { id: string; name: string; sortOrder: number },
>(colours: readonly T[]): T[] {
  return [...colours].sort(compareColours);
}

// Two variants have the same colours whatever the order they were read in.
export function sameColours(
  a: readonly { id: string }[],
  b: readonly { id: string }[],
) {
  return (
    a.length === b.length && a.every(({ id }) => b.some((c) => c.id === id))
  );
}

// A colour variant has at most this many colours: the form refuses more, so
// the label it derives never passes the bound below.
export const largestColourCount = 100;

// A colour name is limited to 50 characters, and a variant joins its colours'
// names. The basket stores that label for offline display; a generous bound
// keeps a hand-edited entry from being accepted.
export const largestVariantLabelLength =
  50 * largestColourCount + 2 * (largestColourCount - 1);
