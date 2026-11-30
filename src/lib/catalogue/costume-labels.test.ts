import { expect, test } from "vitest";
import {
  categories,
  categoryLabels,
  pieceCount,
  sizeTypeLabels,
  sizeTypes,
} from "@/lib/catalogue/costume-labels";

test("names the categories and size types in French", () => {
  expect(categories).toEqual(["BOTTOM", "TOP", "DRESS_JUMPSUIT"]);
  expect(categoryLabels).toEqual({
    BOTTOM: "Bas",
    TOP: "Hauts",
    DRESS_JUMPSUIT: "Robes & combis",
  });
  expect(sizeTypes).toEqual([
    "AGE",
    "LETTER",
    "NUMBER",
    "ONE_SIZE",
    "CUSTOM",
    "COLOR",
  ]);
  expect(sizeTypeLabels).toMatchObject({
    AGE: "Âge",
    ONE_SIZE: "Taille unique (TU)",
    COLOR: "Couleur",
  });
});

test("counts pieces in the singular and the plural", () => {
  expect(pieceCount(0)).toBe("0 pièce");
  expect(pieceCount(1)).toBe("1 pièce");
  expect(pieceCount(2)).toBe("2 pièces");
});
