import { describe, expect, test } from "vitest";
import {
  buildDataFile,
  categoryFromFileName,
  correctColour,
  correctName,
  type RawPage,
  readCount,
  sizeLabelFromPdf,
} from "@/lib/inventory-import/parse";

// Invented tables, shaped like the cells the reader writes.
const header = ["Vêtement", "Couleur", "Taille", "Nombre", "Total"];

function build(rows: string[][], photos = ["a-p1-1.jpg"]) {
  return pages([{ page: 1, rows, photos }]);
}

function pages(list: RawPage[]) {
  let next = 0;
  return buildDataFile(
    [{ file: "Sample", category: "Hauts", pages: list }],
    () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`,
  );
}

function only(rows: string[][], photos?: string[]) {
  const [model] = build(rows, photos).models;
  if (!model) {
    throw new Error("no model");
  }
  return model;
}

describe("buildDataFile", () => {
  test("reads one size per row and checks the total", () => {
    const model = only([
      header,
      ["", "Bleu", "7 ans", "3", ""],
      ["Robe d'essai", "", "8 ans", "2", "5"],
    ]);
    expect(model.name).toBe("Robe d'essai");
    expect(model.colours).toEqual(["Bleu"]);
    expect(model.photo).toBe("a-p1-1.jpg");
    expect(model.variants).toEqual([
      { size: "7 ans", quantity: 3 },
      { size: "8 ans", quantity: 2 },
    ]);
    expect(model.review).toEqual([]);
  });

  test("keeps one stock per size across colour rows", () => {
    const model = only([
      header,
      ["", "Bleu", "M", "6", ""],
      ["Gilet", "Rose", "", "4", "11"],
    ]);
    expect(model.variants).toEqual([{ size: "M", quantity: 10 }]);
    expect(model.colours).toEqual(["Bleu", "Rose"]);
    expect(model.review).toEqual([
      "The PDF's total is 11, the rows add up to 10.",
    ]);
  });

  test("flags a row without a count", () => {
    const model = only([
      header,
      ["", "Noir", "XS", "9", ""],
      ["Haut", "Rouge", "", "", ""],
    ]);
    expect(model.variants).toEqual([{ size: "XS", quantity: 9 }]);
    expect(model.review).toEqual([
      "The row « Rouge » has no count: check whether another row's count covers it.",
    ]);
  });

  test("never drops a size row without saying so", () => {
    const model = only([
      header,
      ["Haut", "", "7 ans", "3", ""],
      ["", "", "8 ans", "", ""],
      ["", "", "9 ans", "2", ""],
    ]);
    expect(model.variants).toHaveLength(2);
    expect(model.review?.join()).toContain("« 8 ans » has no count");
  });

  test("leaves a size that fits no list, or a missing count, empty", () => {
    expect(only([header, ["A", "Vert", "9-11 ans", "4", ""]])).toMatchObject({
      variants: [{ size: null, quantity: 4 }],
      review: ["Size « 9-11 ans » is in no list."],
    });
    expect(only([header, ["B", "Vert", "", "1", ""]]).review).toEqual([
      "The PDF gives no size.",
    ]);
    expect(only([header, ["C", "Vert", "M", "", ""]])).toMatchObject({
      variants: [{ size: "M", quantity: null }],
      review: ["The PDF gives no count."],
    });
    expect(only([header, ["D", "", "M", "beaucoup", ""]]).review).toContain(
      "Count « beaucoup » could not be read.",
    );
  });

  test("gives a table without sizes the adult one size", () => {
    const model = only([
      ["Vêtement", "Couleur", "Nombre"],
      ["Gants", "Noir", "2 paires"],
    ]);
    expect(model.variants).toEqual([{ size: "Sans taille", quantity: 2 }]);
    expect(model.review).toEqual(["Counted in « paires » in the PDF."]);
  });

  test("reads a count written under « Taille »", () => {
    const model = only([
      ["Vêtement", "Couleur", "Taille"],
      ["Masque", "Rouge", "2"],
    ]);
    expect(model.variants).toEqual([{ size: "Sans taille", quantity: 2 }]);
  });

  test("reads counts under « Taille » beside a total under « Nombre »", () => {
    const model = only([
      header,
      ["", "Jaune", "3", "", ""],
      ["Chouchou", "Bleu", "4", "7", ""],
    ]);
    expect(model.variants).toEqual([{ size: "Sans taille", quantity: 7 }]);
    expect(model.colours).toEqual(["Jaune", "Bleu"]);
  });

  test("splits a table of pieces into one costume each", () => {
    const { models } = build([
      ["Vêtement", "Couleur", "Taille", "Caractéristique", "Nombre"],
      ["", "", "", "Jambes", "3"],
      ["Plumes", "Noir", "TU adulte", "Buste", "2"],
    ]);
    expect(models.map((m) => [m.name, m.colours, m.variants])).toEqual([
      ["Plumes - Jambes", ["Noir"], [{ size: "TU adulte", quantity: 3 }]],
      ["Plumes - Buste", ["Noir"], [{ size: "TU adulte", quantity: 2 }]],
    ]);
  });

  test("lists the pages left out, shared names and photo doubts", () => {
    const table = [header, ["Short", "Blanc", "4 ans", "6", ""]];
    const data = pages([
      { page: 1, rows: table, photos: [] },
      { page: 2, rows: table, photos: ["b.jpg", "c.jpg"] },
      { page: 3, rows: [], photos: [] },
      { page: 4, rows: [["texte"]], photos: ["d.jpg"] },
    ]);
    expect(data.leftOut).toEqual([
      { source: "Sample p3", reason: "Blank page." },
      { source: "Sample p4", reason: "No table could be read." },
    ]);
    expect(data.models[0]?.review).toEqual([
      "No photo.",
      "Same name as Sample p2.",
    ]);
    expect(data.models[1]?.review).toEqual([
      "2 photos: the first one is used.",
      "Same name as Sample p1.",
    ]);
  });

  test("proposes only the new colours that are used", () => {
    const data = build([header, ["Cape", "Turquoise", "M", "1", ""]]);
    expect(data.newColours).toEqual([{ name: "Turquoise", hex: "#40e0d0" }]);
  });
});

test("corrects the known spellings", () => {
  expect(correctName("jupe à coeur")).toBe("Jupe à cœurs");
  expect(correctName("Grand Noeud")).toBe("Grand Nœud");
  expect(correctName("T shirt banc")).toBe("T-shirt blanc");
  expect(correctColour("Fushia")).toBe("Fuchsia");
  expect(correctColour("Rose pâle :")).toBe("Rose pâle");
});

test("reads sizes and counts as the PDFs write them", () => {
  expect(sizeLabelFromPdf("TU (environ 4-5 ans")).toBe("TU enfant");
  expect(sizeLabelFromPdf("sur mesure")).toBe("Sur mesure");
  expect(sizeLabelFromPdf("38")).toBe("38");
  expect(sizeLabelFromPdf("10-12 ans")).toBe("10-12 ans");
  expect(sizeLabelFromPdf("11/12 ans")).toBe("11-12 ans");
  expect(sizeLabelFromPdf("11-12")).toBe("11-12 ans");
  expect(sizeLabelFromPdf("TU")).toBeNull();
  expect(readCount("8 (unités")).toEqual({ count: 8, unit: undefined });
  expect(readCount("1 sachet")).toEqual({ count: 1, unit: "sachet" });
});

test("takes the category from the file's name", () => {
  expect(categoryFromFileName("Inventaire - BAS ")).toBe("Bas");
  expect(categoryFromFileName("Inventaire _ Robes, combinaisons")).toBe(
    "Robes & combis",
  );
  expect(categoryFromFileName("Divers")).toBeNull();
});
