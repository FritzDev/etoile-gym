import { describe, expect, it } from "vitest";
import type { CatalogueVariant } from "@/lib/catalogue/catalogue-browse";
import type { ColourRef } from "@/lib/catalogue/colors";
import {
  asksForSize,
  colourChoices,
  initialColourId,
  missingChoice,
  variantAfterColour,
  variantsOfColour,
} from "./colour-choice";

const red = { id: "red", name: "Rouge", hex: "#d00000" };
const blue = { id: "blue", name: "Bleu", hex: "#0000d0" };

function variant(
  id: string,
  sizeValue: string,
  colour: typeof red | null,
  availableQty: number,
  totalQty = 5,
): CatalogueVariant {
  const sizeLabel = sizeValue === "NONE" ? "Sans taille" : `${sizeValue} ans`;
  return {
    id,
    sizeValue,
    sizeType: sizeValue === "NONE" ? "NONE" : "AGE",
    sizeLabel,
    colour,
    label: colour ? `${sizeLabel} · ${colour.name}` : sizeLabel,
    sortOrder: 0,
    totalQty,
    availableQty,
    outQty: totalQty - availableQty,
  };
}

const articleColours: ColourRef[] = [
  { ...blue, sortOrder: 0, active: true },
  { ...red, sortOrder: 1, active: true },
];

const variants = [
  variant("r7", "7", red, 0),
  variant("r9", "9", red, 2),
  variant("b7", "7", blue, 3),
  variant("b9", "9", blue, 0),
];

describe("colourChoices", () => {
  it("sums each colour's sizes, in the order of the article's colours", () => {
    expect(colourChoices(variants, articleColours)).toEqual([
      { ...blue, availableQty: 3, totalQty: 10 },
      { ...red, availableQty: 2, totalQty: 10 },
    ]);
  });

  it("keeps a sold-out colour and ignores colourless variants", () => {
    const choices = colourChoices(
      [variant("r7", "7", red, 0), variant("x", "8", null, 4)],
      articleColours,
    );

    expect(choices).toEqual([{ ...red, availableQty: 0, totalQty: 5 }]);
  });

  it("puts a colour the article no longer lists last", () => {
    expect(colourChoices(variants, [articleColours[1] as ColourRef])).toEqual([
      { ...red, availableQty: 2, totalQty: 10 },
      { ...blue, availableQty: 3, totalQty: 10 },
    ]);
  });
});

describe("variantsOfColour", () => {
  it("keeps the variants of one colour", () => {
    expect(variantsOfColour(variants, "red").map(({ id }) => id)).toEqual([
      "r7",
      "r9",
    ]);
  });
});

describe("initialColourId", () => {
  it("preselects only a single colour that is in stock", () => {
    const only = colourChoices([variant("r9", "9", red, 2)], articleColours);
    const soldOut = colourChoices([variant("r9", "9", red, 0)], articleColours);

    expect(initialColourId(only)).toBe("red");
    expect(initialColourId(soldOut)).toBeNull();
    expect(initialColourId(colourChoices(variants, articleColours))).toBeNull();
    expect(initialColourId([])).toBeNull();
  });
});

describe("variantAfterColour", () => {
  it("keeps the chosen size when the new colour has it in stock", () => {
    expect(variantAfterColour(variants, "blue", "7")).toBe("b7");
  });

  it("asks for a size again when the colour has it sold out or has several", () => {
    expect(variantAfterColour(variants, "red", "7")).toBeNull();
    expect(variantAfterColour(variants, "blue", null)).toBeNull();
  });

  it("chooses the only size of a colour that has one", () => {
    const list = [variant("r", "NONE", red, 2), variant("b", "NONE", blue, 0)];

    expect(variantAfterColour(list, "red", null)).toBe("r");
    expect(variantAfterColour(list, "blue", null)).toBeNull();
  });
});

describe("asksForSize", () => {
  it("is false when the only size is « Sans taille »", () => {
    expect(asksForSize([variant("r", "NONE", red, 2)])).toBe(false);
    expect(asksForSize(variants)).toBe(true);
  });
});

describe("missingChoice", () => {
  const base = { variants, stockByColour: true };

  it("asks for a colour first, then a size", () => {
    expect(missingChoice({ ...base, colourId: null, selectedId: null })).toBe(
      "colour",
    );
    expect(missingChoice({ ...base, colourId: "red", selectedId: null })).toBe(
      "size",
    );
  });

  it("asks for nothing once a variant is chosen, when sold out, or when alone", () => {
    expect(missingChoice({ ...base, colourId: "red", selectedId: "r9" })).toBe(
      null,
    );
    expect(
      missingChoice({
        variants: variants.map((v) => ({ ...v, availableQty: 0 })),
        stockByColour: true,
        colourId: null,
        selectedId: null,
      }),
    ).toBeNull();
    expect(
      missingChoice({
        variants: [variant("r", "NONE", red, 2)],
        stockByColour: true,
        colourId: null,
        selectedId: null,
      }),
    ).toBeNull();
  });

  it("asks only for a size on an article that does not count by colour", () => {
    expect(
      missingChoice({
        variants: [variant("a", "7", null, 2), variant("b", "9", null, 2)],
        stockByColour: false,
        colourId: null,
        selectedId: null,
      }),
    ).toBe("size");
  });
});
