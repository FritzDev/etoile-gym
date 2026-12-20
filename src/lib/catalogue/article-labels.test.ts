import { expect, test } from "vitest";
import {
  pieceCount,
  sizeTypeLabels,
  sizeTypes,
} from "@/lib/catalogue/article-labels";

// A category's French name and symbol are data of its row, never a label in
// the code (docs/DECISIONS.md, 067), so this file no longer names them.
test("names the size types in French", () => {
  expect(sizeTypes).toEqual([
    "AGE",
    "LETTER",
    "NUMBER",
    "ONE_SIZE",
    "CUSTOM",
    "NONE",
  ]);
  expect(sizeTypeLabels).toMatchObject({
    AGE: "Âge",
    ONE_SIZE: "Taille unique (TU)",
  });
});

test("counts pieces in the singular and the plural", () => {
  expect(pieceCount(0)).toBe("0 pièce");
  expect(pieceCount(1)).toBe("1 pièce");
  expect(pieceCount(2)).toBe("2 pièces");
});
