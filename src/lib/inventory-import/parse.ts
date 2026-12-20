// Works out articles from the table cells and photos that
// scripts/inventory-read-pdf.swift reads off each page. It never guesses in
// silence: whatever it could not read with certainty is written in the
// article's `review` notes. Also loaded by scripts run with Node.
import { normalizeNameText } from "@/lib/core/name-text";
import {
  type DataFile,
  type DataModel,
  sizeFromLabel,
} from "@/lib/inventory-import/data-file";

export type RawPage = { page: number; rows: string[][]; photos: string[] };

export type Source = {
  file: string;
  category: string;
  pages: RawPage[];
};

// The size given to an article whose table has no size column.
export const unsizedLabel = "Sans taille";

const spellings: readonly [RegExp, string][] = [
  [/noeud/g, "nœud"],
  [/Noeud/g, "Nœud"],
  [/coeur/g, "cœur"],
  [/Coeur/g, "Cœur"],
  [/à cœur$/g, "à cœurs"],
  [/T[ -]shirt/gi, "T-shirt"],
  [/T-shirt banc$/g, "T-shirt blanc"],
];

export function correctName(raw: string) {
  const name = spellings.reduce(
    (value, [wrong, right]) => value.replace(wrong, right),
    normalizeNameText(raw),
  );
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const colourSpellings: Record<string, string> = {
  fushia: "Fuchsia",
  verts: "Vert",
  bordeau: "Bordeaux",
};

export function correctColour(raw: string) {
  const name = normalizeNameText(raw.replace(/:/g, ""));
  const known = colourSpellings[name.toLowerCase()];
  return known ?? name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

// Colours the migrations do not start with. The swatches are proposals.
const proposedSwatches: Record<string, string> = {
  Léopard: "#c8953c",
  Turquoise: "#40e0d0",
  "Bleu ciel": "#87ceeb",
  "Bleu clair": "#add8e6",
  "Bleu électrique": "#2c75ff",
  "Rose pâle": "#ffd1dc",
  "Jaune pâle": "#fff9b0",
  Fuchsia: "#ff00ff",
  Bordeaux: "#800020",
};

// The label of a size written in a PDF, or null when no list holds it.
export function sizeLabelFromPdf(raw: string) {
  const value = normalizeNameText(raw);
  if (/^TU ?\(.*ans/i.test(value)) {
    return "TU enfant";
  }
  // « 11/12 ans » and « 11-12 » are the range « 11-12 ans ».
  const range = /^(\d+) ?[-/] ?(\d+)( ans)?$/i.exec(value);
  if (range) {
    const years = `${range[1]}-${range[2]} ans`;
    return sizeFromLabel(years) ? years : null;
  }
  const label = /^sur mesure$/i.test(value)
    ? "Sur mesure"
    : /^\d+$/.test(value)
      ? value
      : value.replace(/^tu /i, "TU ");
  return sizeFromLabel(label) ? label : null;
}

// « 28 (unités) », « 2 paires », « 1 sachet »: a number and perhaps a unit.
const countPattern =
  /^(\d+)\s*(paires?|pochettes?|sachets?|\(\s*unités?\s*\)?)?$/i;

export function readCount(raw: string) {
  const match = countPattern.exec(raw.trim());
  if (!match) {
    return null;
  }
  const unit = match[2]?.replace(/[()\s]/g, "");
  return {
    count: Number(match[1]),
    unit: unit && !/^unités?$/i.test(unit) ? unit : undefined,
  };
}

type Column = "name" | "colour" | "size" | "count" | "total" | "piece";
type Line = Partial<Record<Column, string>>;

// The PDFs' French headers.
const columnsByHeader = new Map<string, Column>([
  ["Vêtement", "name"],
  ["Couleur", "colour"],
  ["Taille", "size"],
  ["Nombre", "count"],
  ["Total", "total"],
  ["Caractéristique", "piece"],
]);

// Columns are matched by their header text, not their position: their order
// changes from page to page.
function readLines(rows: string[][]) {
  const header = rows.findIndex((row) => row[0] === "Vêtement");
  if (header === -1) {
    return null;
  }
  const names = rows[header] ?? [];
  const lines = rows.slice(header + 1).map((row) => {
    const line: Line = {};
    row.forEach((cell, index) => {
      const column = columnsByHeader.get(names[index] ?? "");
      if (cell !== "" && column) {
        line[column] = cell;
      }
    });
    return line;
  });
  // Some tables write the count under « Taille » and have no « Nombre ».
  const countUnderSize =
    !names.includes("Nombre") &&
    lines.some((line) => line.size && readCount(line.size));
  // Others write each count under « Taille » and the total under « Nombre ».
  const sizes = lines.flatMap((line) => line.size ?? []);
  const totalUnderCount =
    !countUnderSize &&
    sizes.length > 1 &&
    sizes.every((value) => /^\d+$/.test(value) && !sizeFromLabel(value)) &&
    lines.filter((line) => line.count).length === 1;
  if (totalUnderCount) {
    for (const line of lines) {
      line.total = line.count;
    }
  }
  if (countUnderSize || totalUnderCount) {
    for (const line of lines) {
      line.count = line.size;
      delete line.size;
    }
  }
  return {
    lines,
    sized: names.includes("Taille") && !countUnderSize && !totalUnderCount,
  };
}

function buildModel({
  lines,
  sized,
}: {
  lines: Line[];
  sized: boolean;
}): Omit<DataModel, "id" | "source" | "category" | "photo"> {
  const review = new Set<string>();
  const name = correctName(lines.flatMap((line) => line.name ?? []).join(" "));
  const colours = new Set<string>();
  const variants = new Map<
    string,
    { size: string | null; quantity: number | null }
  >();
  let pdfSize = "";
  let sum = 0;
  // Rows that name a size or a colour but no count.
  const uncounted: string[] = [];

  for (const line of lines) {
    if (line.colour) {
      colours.add(correctColour(line.colour));
    }
    // A size cell merged over several rows is read on the first one.
    if (line.size) {
      pdfSize = line.size;
    }
    if (!line.count) {
      const label = [line.size, line.colour].filter(Boolean).join(" ");
      if (label) {
        uncounted.push(label);
      }
      continue;
    }
    const read = readCount(line.count);
    if (!read) {
      review.add(`Count « ${line.count} » could not be read.`);
    }
    if (read?.unit) {
      review.add(`Counted in « ${read.unit.replace(/s$/, "")}s » in the PDF.`);
    }
    const size = sized ? sizeLabelFromPdf(pdfSize) : unsizedLabel;
    if (size === null) {
      review.add(
        pdfSize
          ? `Size « ${pdfSize} » is in no list.`
          : "The PDF gives no size.",
      );
    }
    const key = size ?? `?${pdfSize}`;
    const previous = variants.get(key);
    const quantity = read
      ? (previous ? (previous.quantity ?? 0) : 0) + read.count
      : null;
    variants.set(key, { size, quantity });
    sum += read?.count ?? 0;
  }

  if (variants.size === 0) {
    variants.set("", {
      size: sized ? sizeLabelFromPdf(pdfSize) : unsizedLabel,
      quantity: null,
    });
    review.add("The PDF gives no count.");
  } else {
    for (const label of uncounted) {
      review.add(
        `The row « ${label} » has no count: check whether another row's count covers it.`,
      );
    }
  }
  const total = lines.map((line) => line.total).find(Boolean);
  if (total !== undefined && Number(total) !== sum) {
    review.add(`The PDF's total is ${total}, the rows add up to ${sum}.`);
  }

  return {
    name,
    colours: [...colours],
    review: [...review],
    variants: [...variants.values()],
  };
}

// A table with « Caractéristique » lists different pieces under one name: each
// piece becomes its own article.
function splitPieces(table: { lines: Line[]; sized: boolean }) {
  if (!table.lines.some((line) => line.piece)) {
    return [table];
  }
  const shared: Line = {};
  for (const line of table.lines) {
    shared.name = [shared.name, line.name].filter(Boolean).join(" ");
    shared.colour ??= line.colour;
    shared.size ??= line.size;
  }
  return table.lines
    .filter((line) => line.piece)
    .map((line) => ({
      sized: table.sized,
      lines: [
        {
          ...shared,
          name: `${shared.name} - ${line.piece}`,
          count: line.count,
        },
      ],
    }));
}

export function buildDataFile(
  sources: readonly Source[],
  newId: () => string,
): DataFile {
  const models: DataModel[] = [];
  const leftOut: DataFile["leftOut"] = [];
  for (const { file, category, pages } of sources) {
    for (const { page, rows, photos } of pages) {
      const source = `${file} p${page}`;
      const table = readLines(rows);
      if (!table) {
        const empty = photos.length === 0 && rows.flat().every((c) => !c);
        leftOut.push({
          source,
          reason: empty ? "Blank page." : "No table could be read.",
        });
        continue;
      }
      for (const piece of splitPieces(table)) {
        const model = buildModel(piece);
        if (photos.length !== 1) {
          model.review?.push(
            photos.length === 0
              ? "No photo."
              : `${photos.length} photos: the first one is used.`,
          );
        }
        models.push({
          id: newId(),
          source,
          category,
          photo: photos[0] ?? null,
          ...model,
        });
      }
    }
  }

  // Names are not unique in the app, but two alike deserve a look.
  const byName = Map.groupBy(models, (model) => model.name.toLowerCase());
  for (const twins of byName.values()) {
    if (twins.length > 1) {
      for (const model of twins) {
        model.review?.push(
          `Same name as ${twins
            .filter((twin) => twin !== model)
            .map((twin) => twin.source)
            .join(", ")}.`,
        );
      }
    }
  }

  const used = new Set(models.flatMap((model) => model.colours));
  const newColours = Object.entries(proposedSwatches)
    .filter(([name]) => used.has(name))
    .map(([name, hex]) => ({ name, hex }));
  return { newColours, leftOut, models };
}

// The category comes only from the file's name.
export function categoryFromFileName(fileName: string) {
  const match = [
    [/accessoires/i, "Accessoires"],
    [/robes/i, "Robes & combis"],
    [/hauts/i, "Hauts"],
    [/bas/i, "Bas"],
  ] as const;
  return match.find(([pattern]) => pattern.test(fileName))?.[1] ?? null;
}
