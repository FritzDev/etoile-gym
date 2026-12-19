import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CatalogueVariant } from "@/lib/catalogue/catalogue-browse";
import {
  ArticleOrder,
  chooseSizeMessage,
  initialSelectedVariantId,
  needsSizeChoice,
} from "./article-order";

function variant(
  id: string,
  label: string,
  availableQty: number,
  totalQty = 5,
): CatalogueVariant {
  return {
    id,
    sizeValue: "8",
    sizeType: "AGE",
    label,
    sortOrder: 0,
    totalQty,
    availableQty,
    outQty: totalQty - availableQty,
  };
}

function render(variants: CatalogueVariant[]) {
  return renderToStaticMarkup(
    <ArticleOrder
      userId="user-1"
      articleModelName="Tutus d’essai"
      variants={variants}
    />,
  );
}

function sizeButton(markup: string, label: string) {
  const labelAt = markup.indexOf(`aria-label="Taille ${label}"`);
  if (labelAt < 0) {
    throw new Error(`no size button ${label}`);
  }
  const start = markup.lastIndexOf("<button", labelAt);
  return markup.slice(start, markup.indexOf(">", labelAt));
}

function buttonWithLabel(markup: string, label: string) {
  const labelAt = markup.indexOf(`aria-label="${label}"`);
  if (labelAt < 0) {
    throw new Error(`no button ${label}`);
  }
  const start = markup.lastIndexOf("<button", labelAt);
  return markup.slice(start, markup.indexOf(">", labelAt));
}

const text = (markup: string) => markup.replace(/<!-- -->/g, "");

function submitButtons(markup: string) {
  return markup.match(/<button[^>]*type="submit"[^>]*>/g) ?? [];
}

function phoneBarStatus(markup: string) {
  const match = text(markup).match(
    /<span class="truncate text-sm font-semibold">([^<]*)<\/span>/,
  );
  return match?.[1] ?? "";
}

describe("ArticleOrder", () => {
  it("preselects the only size when it is in stock, on the server render too", () => {
    const only = variant("size-8", "8 ans", 3);
    const variants = [only];

    expect(initialSelectedVariantId(variants)).toBe(only.id);
    const markup = render(variants);
    expect(sizeButton(markup, "8 ans")).toContain('aria-pressed="true"');
    expect(text(markup)).toContain("3 disponibles");
    expect(text(markup)).toContain("en 8 ans");
    expect(text(markup)).toContain(">Taille 8 ans<");
    expect(markup).not.toContain('role="alert"');
  });

  it("selects nothing when the only size is sold out", () => {
    const variants = [variant("size-8", "8 ans", 0)];
    const markup = render(variants);

    expect(initialSelectedVariantId(variants)).toBeNull();
    expect(sizeButton(markup, "8 ans")).toContain("disabled");
    expect(sizeButton(markup, "8 ans")).not.toContain('aria-pressed="true"');
    expect(text(markup)).toContain("Taille —");
    expect(text(markup)).not.toContain(">Taille 8 ans<");
    expect(phoneBarStatus(markup)).toBe("Épuisé");
    expect(markup).not.toContain('role="alert"');
  });

  it("selects nothing by default when several sizes exist", () => {
    const variants = [
      variant("size-8", "8 ans", 3),
      variant("size-10", "10 ans", 2),
    ];
    const markup = render(variants);

    expect(initialSelectedVariantId(variants)).toBeNull();
    expect(markup).not.toContain('aria-pressed="true"');
    expect(text(markup)).toContain("Taille —");
    expect(text(markup)).toContain("Choisissez une taille");
    expect(markup).not.toContain('role="alert"');
  });

  it("asks for a size when several sizes exist and the only in-stock one is not chosen", () => {
    const soldOut = variant("size-8", "8 ans", 0);
    const inStock = variant("size-10", "10 ans", 2);
    const variants = [soldOut, inStock];
    const markup = render(variants);

    expect(initialSelectedVariantId(variants)).toBeNull();
    expect(needsSizeChoice(variants, null)).toBe(true);
    expect(sizeButton(markup, "8 ans")).toContain("disabled");
    expect(sizeButton(markup, "10 ans")).not.toContain('aria-pressed="true"');
    expect(text(markup)).toContain("Taille —");
    expect(text(markup)).toContain("Choisissez une taille");
    expect(phoneBarStatus(markup)).toBe("Choisissez une taille");
    expect(markup).not.toContain('role="alert"');
  });

  it("leaves the controls disabled when every size is sold out", () => {
    const variants = [
      variant("size-8", "8 ans", 0),
      variant("size-10", "10 ans", 0),
    ];
    const markup = render(variants);

    expect(initialSelectedVariantId(variants)).toBeNull();
    expect(needsSizeChoice(variants, null)).toBe(false);
    expect(markup).not.toContain('aria-pressed="true"');
    expect(text(markup)).not.toContain("Choisissez une taille");
    expect(phoneBarStatus(markup)).toBe("Épuisé");
    expect(markup).not.toContain('role="alert"');
    expect(buttonWithLabel(markup, "Retirer un")).toContain("disabled");
    expect(buttonWithLabel(markup, "Ajouter un")).toContain("disabled");
    expect(markup).toMatch(/<input[^>]*id="article-quantity"[^>]*disabled/);
    const submits = submitButtons(markup);
    expect(submits.length).toBeGreaterThan(0);
    for (const submit of submits) {
      expect(submit).toContain("disabled");
    }
  });

  it("keeps the empty state when the article has no size", () => {
    const markup = render([]);

    expect(initialSelectedVariantId([])).toBeNull();
    expect(text(markup)).toContain("Aucune taille disponible pour l’instant.");
    expect(markup).not.toContain('aria-pressed="true"');
    expect(markup).not.toContain('role="alert"');
  });

  it("asks for a size only when several sizes are offered and none is chosen", () => {
    const variants = [
      variant("size-8", "8 ans", 3),
      variant("size-10", "10 ans", 2),
    ];

    expect(chooseSizeMessage).toBe("Choisissez une taille.");
    expect(needsSizeChoice(variants, null)).toBe(true);
    expect(needsSizeChoice(variants, variants[0]?.id ?? null)).toBe(false);
    expect(needsSizeChoice([variant("size-8", "8 ans", 0)], null)).toBe(false);
    expect(
      needsSizeChoice(
        [variant("size-8", "8 ans", 0), variant("size-10", "10 ans", 0)],
        null,
      ),
    ).toBe(false);
    expect(
      needsSizeChoice(
        [variant("size-8", "8 ans", 0), variant("size-10", "10 ans", 2)],
        null,
      ),
    ).toBe(true);
    expect(needsSizeChoice([], null)).toBe(false);
  });
});
