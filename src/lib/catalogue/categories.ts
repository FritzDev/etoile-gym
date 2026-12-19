// The categories (« Catégories ») admins keep (docs/DECISIONS.md, 067). Their
// French name, symbol and order live in the database; this module only holds
// the four categories the migration starts with, and the helpers every screen
// shares. Terms follow docs/GLOSSARY.md.

// What a screen needs to show a category: its name is always written next to
// its symbol, never alone.
export type CategoryOption = {
  id: string;
  name: string;
  symbol: string;
  sortOrder: number;
};

// A category as an article model carries it: a deactivated category stays on
// the model that has it and is still shown there.
export type CategoryRef = CategoryOption & { active: boolean };

// The French names, the symbols and the order are the ones the enum held, plus
// the one the enum never had.
const startingCategoryDefinitions = [
  { key: "BOTTOM", name: "Bas", symbol: "👖" },
  { key: "TOP", name: "Hauts", symbol: "👕" },
  { key: "DRESS_JUMPSUIT", name: "Robes & combis", symbol: "👗" },
  { key: "ACCESSORIES", name: "Accessoires", symbol: "🎀" },
] as const;

export type StartingCategoryKey =
  (typeof startingCategoryDefinitions)[number]["key"];

// The fixed ids of the four categories the migration inserts. A seed only
// links its models to them; it never creates a category. The migration repeats
// these ids, names, symbols and order in SQL, and a test keeps the two in
// step.
const startingCategoryId = (number: number) =>
  `ca000000-0000-7000-8000-${String(number).padStart(12, "0")}`;

export const startingCategories: readonly (CategoryOption & {
  key: StartingCategoryKey;
})[] = startingCategoryDefinitions.map((category, sortOrder) => ({
  ...category,
  id: startingCategoryId(sortOrder + 1),
  sortOrder,
}));

export const startingCategoryIds = Object.fromEntries(
  startingCategories.map(({ key, id }) => [key, id]),
) as Record<StartingCategoryKey, string>;

// The order of the list, whatever order the rows came back in. Two categories
// may share an order: the name then decides, so the screens stay stable.
export function compareCategories(
  a: { id: string; name: string; sortOrder: number },
  b: { id: string; name: string; sortOrder: number },
) {
  return (
    a.sortOrder - b.sortOrder ||
    a.name.localeCompare(b.name, "fr") ||
    a.id.localeCompare(b.id)
  );
}

export function sortCategories<
  T extends { id: string; name: string; sortOrder: number },
>(categories: readonly T[]): T[] {
  return [...categories].sort(compareCategories);
}

// A category is never blank and holds one emoji, which the shared Zod schema
// checks; the database check stops at a length bound. A category name is
// limited to 50 characters.
export const largestCategoryNameLength = 50;
export const largestCategorySymbolLength = 32;
