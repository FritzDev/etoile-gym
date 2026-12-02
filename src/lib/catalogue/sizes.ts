// The fixed list of a variant's sizes, one list per size type (docs/DECISIONS.md,
// 035). The code and the database store the English value; the screens show the
// French label, which is derived here and never stored. The order of a list is
// the order the filter and the screens show its values in.
import type { Prisma } from "@/generated/prisma/client";
import type { SizeType } from "@/generated/prisma/enums";
import {
  type ColourOption,
  type ColourRef,
  sortColours,
} from "@/lib/catalogue/colors";

export const ageValues = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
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

// A COLOR variant has no size value: it is its colours (decision 033).
export type SizeTypeWithValue = Exclude<SizeType, "COLOR">;

export const sizeValues: Record<SizeTypeWithValue, readonly string[]> = {
  AGE: ageValues,
  LETTER: letterValues,
  NUMBER: numberValues,
  ONE_SIZE: oneSizeValues,
  CUSTOM: customValues,
};

// The values a form offers for a type, in the list's order.
export function sizeValuesFor(sizeType: SizeType): readonly string[] {
  return sizeType === "COLOR" ? [] : sizeValues[sizeType];
}

export function isSizeValue(sizeType: SizeType, value: string | null): boolean {
  return (
    value !== null &&
    sizeType !== "COLOR" &&
    sizeValues[sizeType].includes(value)
  );
}

// Where a value sits in its list, for the default order.
export function sizeValueRank(
  sizeType: SizeType,
  value: string | null,
): number {
  if (value === null || sizeType === "COLOR") {
    return 0;
  }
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
  return value;
}

// The label of a colour variant from names already in the list's order, or
// from a raw query that ordered them.
export function joinColourNames(names: readonly string[]): string {
  return names.length === 0 ? "Couleur" : names.join(", ");
}

// The one label every screen shows for a variant. A colour variant is named by
// its colours' current names, in the list's order: a rename shows everywhere.
export function variantLabel({
  sizeType,
  sizeValue,
  colours,
}: {
  sizeType: SizeType;
  sizeValue: string | null;
  colours: readonly ColourOption[];
}): string {
  if (sizeType === "COLOR") {
    return joinColourNames(sortColours(colours).map(({ name }) => name));
  }
  return sizeValue === null ? "" : sizeValueLabel(sizeType, sizeValue);
}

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
  colors: { select: { colour: { select: colourFields } } },
} satisfies Prisma.VariantSelect;

export type StoredColour = Prisma.ColourGetPayload<{
  select: typeof colourFields;
}>;

export function toColourRef(row: StoredColour): ColourRef {
  const { deactivatedAt, ...colour } = row;
  return { ...colour, active: deactivatedAt === null };
}

// The label of a variant whose colours are already read.
export function toVariantLabel(row: {
  sizeType: SizeType;
  sizeValue: string | null;
  colours: readonly ColourOption[];
}): string {
  return variantLabel(row);
}

// The label of a variant read with variantLabelSelect, whose colours are rows.
export function toVariantLabelFromRow(row: {
  sizeType: SizeType;
  sizeValue: string | null;
  colors: readonly { colour: StoredColour }[];
}): string {
  return toVariantLabel({
    sizeType: row.sizeType,
    sizeValue: row.sizeValue,
    colours: row.colors.map(({ colour }) => toColourRef(colour)),
  });
}

// What a variant read with variantLabelSelect carries as its colours.
export function toColourRefs(
  rows: readonly { colour: StoredColour }[],
): ColourRef[] {
  return sortColours(rows.map(({ colour }) => toColourRef(colour)));
}

// Two variants of one model tie on their sort order: the order is the value's
// place in its list, then the label. A colour variant has no value, so its
// colours' label decides. Never the stored value as text, whose order is not
// the list's (docs/lessons-learned.md, L25).
export function compareVariantOrder(
  a: { sizeType: SizeType; sizeValue: string | null; label: string },
  b: { sizeType: SizeType; sizeValue: string | null; label: string },
): number {
  return (
    sizeValueRank(a.sizeType, a.sizeValue) -
      sizeValueRank(b.sizeType, b.sizeValue) ||
    a.label.localeCompare(b.label, "fr")
  );
}

// The longest label variantLabel() can derive, so the basket's copy of a label
// follows the lists instead of a hand-picked number. A colour name holds at
// most 50 characters; the bound on how many a variant carries is in colors.ts.
export { largestVariantLabelLength } from "@/lib/catalogue/colors";
