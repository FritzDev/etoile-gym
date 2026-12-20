// Choosing a colour, then a size, on an article that counts its stock per
// colour (docs/DECISIONS.md, 079 and 081). Pure helpers: the screen holds the
// state.
import type { CatalogueVariant } from "@/lib/catalogue/catalogue-browse";
import type { ColourRef } from "@/lib/catalogue/colors";

export type ColourChoice = {
  id: string;
  name: string;
  hex: string;
  // What the colour's sizes hold together.
  availableQty: number;
  totalQty: number;
};

// What is still missing for a variant to be chosen.
export type MissingChoice = "colour" | "size" | null;

// The colours the article's variants count stock in, in the order of the
// article's colours, with what each holds in all its sizes. A sold-out colour is
// kept: it is shown as such and cannot be chosen.
export function colourChoices(
  variants: readonly CatalogueVariant[],
  articleColours: readonly ColourRef[],
): ColourChoice[] {
  const found = new Map<string, ColourChoice>();
  for (const { colour, availableQty, totalQty } of variants) {
    if (colour === null) {
      continue;
    }
    const known = found.get(colour.id);
    if (known) {
      known.availableQty += availableQty;
      known.totalQty += totalQty;
    } else {
      found.set(colour.id, { ...colour, availableQty, totalQty });
    }
  }
  const rank = new Map(articleColours.map(({ id }, index) => [id, index]));
  return [...found.values()].sort(
    (a, b) =>
      (rank.get(a.id) ?? articleColours.length) -
      (rank.get(b.id) ?? articleColours.length),
  );
}

// The variants of one colour, in the order the screen lists them.
export function variantsOfColour(
  variants: readonly CatalogueVariant[],
  colourId: string,
): CatalogueVariant[] {
  return variants.filter(({ colour }) => colour?.id === colourId);
}

// A colour is preselected when it is the article's only one and is in stock, as
// the only size is.
export function initialColourId(choices: readonly ColourChoice[]) {
  const only = choices.length === 1 ? choices[0] : undefined;
  return only !== undefined && only.availableQty > 0 ? only.id : null;
}

// The variant a colour leads to. The size already chosen is kept when the colour
// has it in stock; a colour with a single size is ready to add, so that size is
// chosen for the coach. Otherwise the coach still has to pick a size.
export function variantAfterColour(
  variants: readonly CatalogueVariant[],
  colourId: string,
  sizeValue: string | null,
): string | null {
  const ofColour = variantsOfColour(variants, colourId);
  const kept = ofColour.find(
    (variant) => variant.sizeValue === sizeValue && variant.availableQty > 0,
  );
  if (kept) {
    return kept.id;
  }
  const only = ofColour.length === 1 ? ofColour[0] : undefined;
  return only !== undefined && only.availableQty > 0 ? only.id : null;
}

// « Sans taille » is no choice: an article whose every size is that one asks
// for a colour only.
export function asksForSize(variants: readonly CatalogueVariant[]) {
  return variants.some(({ sizeType }) => sizeType !== "NONE");
}

// What a tap on a quantity or add control must explain. Sold-out choices cannot
// be chosen, so an article with nothing in stock, or with one choice only, has
// nothing to ask for.
export function missingChoice({
  variants,
  stockByColour,
  colourId,
  selectedId,
}: {
  variants: readonly CatalogueVariant[];
  stockByColour: boolean;
  colourId: string | null;
  selectedId: string | null;
}): MissingChoice {
  if (
    selectedId !== null ||
    variants.length <= 1 ||
    !variants.some(({ availableQty }) => availableQty > 0)
  ) {
    return null;
  }
  if (!stockByColour) {
    return "size";
  }
  return colourId === null ? "colour" : "size";
}
