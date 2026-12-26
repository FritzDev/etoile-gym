// The fixed list of a variant's sizes, one list per size type (docs/DECISIONS.md,
// 035). The code and the database store the English value; the screens show the
// French label, which is derived here and never stored. The order of a list is
// the order the filter and the screens show its values in. Every variant has a
// size, and a variant of an article that counts stock by colour has a colour
// too (docs/DECISIONS.md, 045 and 079).
import type { Prisma } from "@/generated/prisma/client";
import type { SizeType } from "@/generated/prisma/enums";
import { type ColourRef, sortColours } from "@/lib/catalogue/colors";

// Single years, and the ranges the club's articles are labelled with, each
// placed after its lower age (docs/DECISIONS.md, 072).
export const ageValues = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "8-10",
  "9",
  "10",
  "10-11",
  "10-12",
  "11",
  "11-12",
  "12",
  "12-13",
  "13",
  "13-14",
  "14",
  "15",
  "16",
] as const;

export const letterValues = ["XS", "S", "M", "L", "XL", "2XL", "3XL"] as const;

export const numberValues = [
  "32",
  "34",
  "36",
  "38",
  "40",
  "42",
  "44",
  "46",
  "48",
  "50",
] as const;

// One size is either for an adult or for a child: no other spelling.
export const oneSizeValues = ["ADULT", "CHILD"] as const;

export const customValues = ["CUSTOM"] as const;

// For what has no size, mostly accessories.
export const noSizeValues = ["NONE"] as const;

export const sizeValues: Record<SizeType, readonly string[]> = {
  AGE: ageValues,
  LETTER: letterValues,
  NUMBER: numberValues,
  ONE_SIZE: oneSizeValues,
  CUSTOM: customValues,
  NONE: noSizeValues,
};

// The values a form offers for a type, in the list's order.
export function sizeValuesFor(sizeType: SizeType): readonly string[] {
  return sizeValues[sizeType];
}

export function isSizeValue(sizeType: SizeType, value: string): boolean {
  return sizeValues[sizeType].includes(value);
}

// Where a value sits in its list, for the default order.
export function sizeValueRank(sizeType: SizeType, value: string): number {
  const rank = sizeValues[sizeType].indexOf(value);
  return rank === -1 ? sizeValues[sizeType].length : rank;
}

// The French label of one stored value.
export function sizeValueLabel(sizeType: SizeType, value: string): string {
  if (sizeType === "AGE") {
    return `${value} ans`;
  }
  if (sizeType === "ONE_SIZE") {
    return value === "ADULT" ? "TU adulte" : "TU enfant";
  }
  if (sizeType === "CUSTOM") {
    return "Sur mesure";
  }
  if (sizeType === "NONE") {
    return "Sans taille";
  }
  return value;
}

// The separator between a size and a colour in a label.
const labelSeparator = " · ";

// The sizes the word « Taille » reads well before: not « Sans taille » nor
// « Sur mesure ».
const wordedSizeLabels = new Set(
  (["AGE", "LETTER", "NUMBER", "ONE_SIZE"] as const).flatMap((sizeType) =>
    sizeValues[sizeType].map((value) => sizeValueLabel(sizeType, value)),
  ),
);

// Whether a variant's label starts with a size, so a screen may write
// « Taille » before it. A colour alone is not a size (docs/DECISIONS.md, 079).
export function startsWithSize(label: string): boolean {
  return wordedSizeLabels.has(label.split(labelSeparator)[0]);
}

// « Taille 8 ans · Rouge », but only « Rouge » for a colour alone.
export function labelWithSizeWord(label: string): string {
  return startsWithSize(label) ? `Taille ${label}` : label;
}

// The longest colour name (docs/DECISIONS.md, 036) and the longest size label
// ("10-12 ans", "TU adulte"), which bound the longest label a variant can
// derive.
const longestColourName = 50;
const longestSizeLabel = 11;

// The one label every screen shows for a variant: its size, then its colour
// when it counts stock by colour (docs/DECISIONS.md, 079). « 10 ans · Rouge »,
// and only « Rouge » when the size is « Sans taille ». Derived on every read,
// never stored, so a renamed colour shows at once.
export function variantLabel({
  sizeType,
  sizeValue,
  colourName,
}: {
  sizeType: SizeType;
  sizeValue: string;
  colourName?: string | null;
}): string {
  const size = sizeValueLabel(sizeType, sizeValue);
  if (colourName === undefined || colourName === null) {
    return size;
  }
  return sizeType === "NONE"
    ? colourName
    : `${size}${labelSeparator}${colourName}`;
}

// The longest label a list can derive. The basket stores the label on the
// phone, so a hand-edited entry is bounded.
export const largestVariantLabelLength =
  longestSizeLabel + labelSeparator.length + longestColourName;

// The columns of a colour every screen reads. Query them with this select, so
// no screen builds a label from half of its inputs.
export const colourFields = {
  id: true,
  name: true,
  hex: true,
  sortOrder: true,
  deactivatedAt: true,
} satisfies Prisma.ColourSelect;

export const variantLabelSelect = {
  sizeValue: true,
  sizeType: true,
  colour: { select: { name: true } },
} satisfies Prisma.VariantSelect;

export type StoredColour = Prisma.ColourGetPayload<{
  select: typeof colourFields;
}>;

export function toColourRef(row: StoredColour): ColourRef {
  const { deactivatedAt, ...colour } = row;
  return { ...colour, active: deactivatedAt === null };
}

// The label of a variant read with variantLabelSelect.
export function toVariantLabelFromRow({
  sizeType,
  sizeValue,
  colour,
}: {
  sizeType: SizeType;
  sizeValue: string;
  colour?: { name: string } | null;
}): string {
  return variantLabel({ sizeType, sizeValue, colourName: colour?.name });
}

// What a model's colours read as rows carry.
export function toColourRefs(
  rows: readonly { colour: StoredColour }[],
): ColourRef[] {
  return sortColours(rows.map(({ colour }) => toColourRef(colour)));
}

// Two variants of one model tie on their sort order: the value's place in its
// list, then the label. Never the stored value as text, whose order is not the
// list's (docs/lessons-learned.md, L25).
export function compareVariantOrder(
  a: { sizeType: SizeType; sizeValue: string; label: string },
  b: { sizeType: SizeType; sizeValue: string; label: string },
): number {
  return (
    sizeValueRank(a.sizeType, a.sizeValue) -
      sizeValueRank(b.sizeType, b.sizeValue) ||
    a.label.localeCompare(b.label, "fr")
  );
}
