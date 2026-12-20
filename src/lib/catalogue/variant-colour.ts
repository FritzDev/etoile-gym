// What a variant's colour must be (docs/DECISIONS.md, 079). The database holds
// the foreign key and the unique index; the rest depends on the article's
// settings and is enforced here, by every write that sets a variant's colour or
// makes an archived variant active again.

export type VariantColourProblem =
  // The article counts stock by colour and the variant has none.
  | "colour-required"
  // The article does not count stock by colour and the variant has one.
  | "colour-not-allowed"
  // The colour is not one of the article's.
  | "colour-not-of-article";

// A variant has a colour when and only when its article counts stock by colour,
// and the colour is one of the article's. An archived variant may have none
// (history): it can have been archived before the article counted by colour.
export function variantColourProblem({
  stockByColour,
  colourId,
  articleColourIds,
  archived,
}: {
  stockByColour: boolean;
  colourId: string | null;
  articleColourIds: readonly string[];
  archived: boolean;
}): VariantColourProblem | null {
  if (!stockByColour) {
    return colourId === null ? null : "colour-not-allowed";
  }
  if (colourId === null) {
    return archived ? null : "colour-required";
  }
  return articleColourIds.includes(colourId) ? null : "colour-not-of-article";
}
