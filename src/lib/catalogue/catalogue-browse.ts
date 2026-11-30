// Reading the catalogue as a coach browses it. Models and variants that are
// archived never reach these functions' results (docs/DECISIONS.md, 028), and
// available stock is read at request time: nothing here is cached.
//
// The filters work on the rows the caller has read, so the same functions can
// be tested without PostgreSQL. The page still re-reads the database on every
// request (docs/DECISIONS.md, 021).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { Category, SizeType } from "@/generated/prisma/enums";
import { categorySchema } from "@/lib/catalogue/catalogue-schemas";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";

export type CatalogueVariant = {
  id: string;
  label: string;
  sizeType: SizeType;
  sortOrder: number;
  totalQty: number;
  availableQty: number;
  // What is reserved or checked out.
  outQty: number;
};

export type CatalogueModel = {
  id: string;
  name: string;
  category: Category;
  variants: CatalogueVariant[];
};

// A model as the list shows it: the available quantity is that of the selected
// size, or of every active variant when no size is selected.
export type CatalogueListing = CatalogueModel & {
  availableQty: number;
  soldOut: boolean;
};

export type AvailabilityFilter = "all" | "available" | "sold-out";

export type CatalogueFilters = {
  search: string;
  category: Category | null;
  size: string | null;
  availability: AvailabilityFilter;
};

export type CatalogueFiltersInput = {
  [key: string]: string | string[] | undefined;
};

export type CatalogueSizeGroup = {
  sizeType: SizeType;
  labels: string[];
};

// Ages first: most of the inventory is children's sizes. The rest follows the
// order of docs/GLOSSARY.md.
export const sizeTypeOrder: readonly SizeType[] = [
  "AGE",
  "LETTER",
  "NUMBER",
  "ONE_SIZE",
  "CUSTOM",
  "COLOR",
];

const collator = new Intl.Collator("fr", {
  numeric: true,
  sensitivity: "base",
});

// Letters do not sort the way a dictionary would: XS comes before S, and XXL
// after XL.
const letterOrder = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL"];

const modelSelect = {
  id: true,
  name: true,
  category: true,
  variants: {
    where: { archivedAt: null },
    select: {
      id: true,
      label: true,
      sizeType: true,
      sortOrder: true,
      totalQty: true,
      availableQty: true,
    },
  },
} satisfies Prisma.CostumeModelSelect;

type StoredModel = Prisma.CostumeModelGetPayload<{
  select: typeof modelSelect;
}>;

function byName(
  a: { name: string; id: string },
  b: { name: string; id: string },
) {
  return a.name.localeCompare(b.name, "fr") || a.id.localeCompare(b.id);
}

function byVariantOrder(a: CatalogueVariant, b: CatalogueVariant) {
  return (
    a.sortOrder - b.sortOrder ||
    collator.compare(a.label, b.label) ||
    a.id.localeCompare(b.id)
  );
}

function toModel(model: StoredModel): CatalogueModel {
  const variants = model.variants
    .map(({ id, label, sizeType, sortOrder, totalQty, availableQty }) => ({
      id,
      label,
      sizeType,
      sortOrder,
      totalQty,
      availableQty,
      outQty: totalQty - availableQty,
    }))
    .sort(byVariantOrder);
  return {
    id: model.id,
    name: model.name,
    category: model.category,
    variants,
  };
}

// --- Reading -----------------------------------------------------------------

export async function readCatalogueModels(
  client: PrismaClient,
): Promise<CatalogueModel[]> {
  const models = await client.costumeModel.findMany({
    where: { archivedAt: null },
    select: modelSelect,
  });
  return models.map(toModel).sort(byName);
}

// An archived model, like an unknown one, has no page.
export async function readCatalogueModel(
  client: PrismaClient,
  costumeModelId: string,
): Promise<CatalogueModel | null> {
  const model = await client.costumeModel.findUnique({
    where: { id: costumeModelId },
    select: { ...modelSelect, archivedAt: true },
  });
  if (!model || model.archivedAt !== null) {
    return null;
  }
  return toModel({
    id: model.id,
    name: model.name,
    category: model.category,
    variants: model.variants,
  });
}

// --- Filters -----------------------------------------------------------------

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

// An invalid value is ignored rather than refused: a link shared with an old
// category must still open the catalogue.
export function parseCatalogueFilters(
  input: CatalogueFiltersInput,
): CatalogueFilters {
  const category = categorySchema.safeParse(firstValue(input.category));
  const availability = firstValue(input.availability);
  const size = normalizeCostumeText(firstValue(input.size) ?? "").slice(0, 50);

  return {
    search: normalizeCostumeText(firstValue(input.q) ?? "").slice(0, 100),
    category: category.success ? category.data : null,
    size: size === "" ? null : size,
    availability:
      availability === "available" || availability === "sold-out"
        ? availability
        : "all",
  };
}

export function hasActiveFilters(filters: CatalogueFilters) {
  return (
    filters.search !== "" ||
    filters.category !== null ||
    filters.size !== null ||
    filters.availability !== "all"
  );
}

// Search ignores case and accents, the way a coach types on a phone: « ete »
// finds « été ». Ligatures and curly apostrophes count as their plain letters.
export function normalizeForSearch(value: string) {
  return (
    value
      // Before stripping diacritics: U+00B4 and U+0060 are Diacritic, so the
      // strip would delete them instead of turning them into an apostrophe.
      .replace(/[’‘`´]/g, "'")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/œ/gi, "oe")
      .replace(/æ/gi, "ae")
      .toLocaleLowerCase("fr")
      .replace(/\s+/gu, " ")
      .trim()
  );
}

export function matchesSearch(name: string, search: string) {
  const query = normalizeForSearch(search);
  return query === "" || normalizeForSearch(name).includes(query);
}

function sameLabel(a: string, b: string) {
  return a.toLocaleLowerCase("fr") === b.toLocaleLowerCase("fr");
}

// --- Sizes -------------------------------------------------------------------

function compareSizeLabels(sizeType: SizeType, a: string, b: string) {
  if (sizeType === "LETTER") {
    const rankA = letterOrder.indexOf(a.toUpperCase());
    const rankB = letterOrder.indexOf(b.toUpperCase());
    if (rankA !== rankB) {
      if (rankA === -1) return 1;
      if (rankB === -1) return -1;
      return rankA - rankB;
    }
  }
  return collator.compare(a, b) || a.localeCompare(b, "fr");
}

// One entry per size across the catalogue, grouped by type. A label that two
// models use with different types appears once, under the first type.
export function groupCatalogueSizes(
  models: CatalogueModel[],
): CatalogueSizeGroup[] {
  const sizes = new Map<
    string,
    { label: string; sizeType: SizeType; rank: number }
  >();

  for (const model of models) {
    for (const variant of model.variants) {
      const key = variant.label.toLocaleLowerCase("fr");
      const rank = sizeTypeOrder.indexOf(variant.sizeType);
      const known = sizes.get(key);
      if (!known || rank < known.rank) {
        sizes.set(key, {
          label: variant.label,
          sizeType: variant.sizeType,
          rank,
        });
      }
    }
  }

  return sizeTypeOrder
    .map((sizeType) => ({
      sizeType,
      labels: [...sizes.values()]
        .filter((size) => size.sizeType === sizeType)
        .map((size) => size.label)
        .sort((a, b) => compareSizeLabels(sizeType, a, b)),
    }))
    .filter((group) => group.labels.length > 0);
}

// The size select can only show a label the catalogue spells the same way. A
// shared address may use another case, and a size that no longer exists is
// ignored instead of filtering the list while the select shows « Toutes ».
export function resolveCatalogueSize(
  sizes: CatalogueSizeGroup[],
  size: string | null,
): string | null {
  if (size === null) {
    return null;
  }
  for (const group of sizes) {
    const match = group.labels.find((label) => sameLabel(label, size));
    if (match) {
      return match;
    }
  }
  return null;
}

// --- Listing -----------------------------------------------------------------

function variantsForSize(model: CatalogueModel, size: string | null) {
  return size === null
    ? model.variants
    : model.variants.filter((variant) => sameLabel(variant.label, size));
}

export function listCatalogueModels(
  models: CatalogueModel[],
  filters: CatalogueFilters,
): CatalogueListing[] {
  return models.flatMap((model) => {
    const variants = variantsForSize(model, filters.size);
    // A selected size lists only the models that offer it, sold out or not.
    if (filters.size !== null && variants.length === 0) {
      return [];
    }
    if (filters.category !== null && model.category !== filters.category) {
      return [];
    }
    if (!matchesSearch(model.name, filters.search)) {
      return [];
    }

    const availableQty = variants.reduce(
      (total, variant) => total + variant.availableQty,
      0,
    );
    // A model without an active size has no stock yet, which is not the same as
    // being sold out: it has no « Épuisé » mark and no sold-out filter match.
    const soldOut = variants.length > 0 && availableQty === 0;
    if (filters.availability === "available" && availableQty === 0) {
      return [];
    }
    if (filters.availability === "sold-out" && !soldOut) {
      return [];
    }

    return [{ ...model, availableQty, soldOut }];
  });
}
