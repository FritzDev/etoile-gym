// The fixed list of a variant's sizes, one list per size type (docs/DECISIONS.md,
// 035). The code and the database store the English value; the screens show the
// French label, which is derived here and never stored. The order of a list is
// the order the filter and the screens show its values in.
import type { Color, SizeType } from "@/generated/prisma/enums";
import { colorLabels, sortColors } from "@/lib/catalogue/colors";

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

// The one label every screen shows for a variant. A colour variant is named by
// its colours, in the fixed list's order.
export function variantLabel({
  sizeType,
  sizeValue,
  colors,
}: {
  sizeType: SizeType;
  sizeValue: string | null;
  colors: readonly Color[];
}): string {
  if (sizeType === "COLOR") {
    const labels = sortColors(colors).map((color) => colorLabels[color]);
    return labels.length === 0 ? "Couleur" : labels.join(", ");
  }
  return sizeValue === null ? "" : sizeValueLabel(sizeType, sizeValue);
}
