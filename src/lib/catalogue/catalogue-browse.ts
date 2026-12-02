// Reading the catalogue as a coach browses it. Models and variants that are
// archived never reach these functions' results (docs/DECISIONS.md, 028), and
// available stock is read at request time: nothing here is cached.
//
// The list is read one page at a time, in the database, by a stable order and a
// cursor (docs/DECISIONS.md, 044): a page never brings every row, and a row
// inserted while a coach scrolls neither repeats nor hides another. The filters
// and the search are applied by the same read, so an empty page is a real empty
// result, not a page whose matches are further down.
import {
  type Prisma,
  type PrismaClient,
  Prisma as PrismaModule,
} from "@/generated/prisma/client";
import type { Category, SizeType } from "@/generated/prisma/enums";
import { categorySchema, colorSchema } from "@/lib/catalogue/catalogue-schemas";
import type { ColourOption, ColourRef } from "@/lib/catalogue/colors";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";
import {
  compareVariantOrder,
  sizeValueLabel,
  sizeValueRank,
  toColourRefs,
  toVariantLabel,
  variantLabelSelect,
} from "@/lib/catalogue/sizes";
import {
  decodePageCursor,
  defaultPageSize,
  type PageCursor,
  type PageSlice,
  takePage,
} from "@/lib/core/pagination";

export type CatalogueVariant = {
  id: string;
  // The stored value of the fixed list, null for a colour variant.
  sizeValue: string | null;
  sizeType: SizeType;
  // The French label derived from the value or the colours.
  label: string;
  sortOrder: number;
  // The list's order, whatever order the rows came back in.
  colors: ColourRef[];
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

// A model as the list shows it: what the card needs, and nothing else. The
// variants stay out of the list, which keeps a page small.
export type CatalogueListItem = {
  id: string;
  name: string;
  category: Category;
  // The matching variants' availability: those of the chosen size and colour,
  // or every active variant when neither is selected.
  availableQty: number;
  soldOut: boolean;
};

export type AvailabilityFilter = "all" | "available" | "sold-out";

export type CatalogueFilters = {
  search: string;
  category: Category | null;
  size: string | null;
  // The stable id of a colour row.
  color: string | null;
  availability: AvailabilityFilter;
};

export type CatalogueFiltersInput = {
  [key: string]: string | string[] | undefined;
};

export type CatalogueSizeGroup = {
  sizeType: SizeType;
  // The stored value and the French label, in the list's order.
  sizes: { value: string; label: string }[];
};

export type CatalogueSize = {
  sizeType: SizeType;
  value: string;
  label: string;
};

export type CataloguePage = PageSlice<CatalogueListItem> & {
  // The number of pages this read brought, so an address never claims more.
  pages: number;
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

const modelSelect = {
  id: true,
  name: true,
  category: true,
  variants: {
    where: { archivedAt: null },
    select: {
      id: true,
      ...variantLabelSelect,
      sortOrder: true,
      totalQty: true,
      availableQty: true,
    },
  },
} satisfies Prisma.CostumeModelSelect;

type StoredModel = Prisma.CostumeModelGetPayload<{
  select: typeof modelSelect;
}>;

function byVariantOrder(a: CatalogueVariant, b: CatalogueVariant) {
  return a.sortOrder - b.sortOrder || compareVariantOrder(a, b);
}

function toModel(model: StoredModel): CatalogueModel {
  const variants = model.variants
    .map(
      ({
        id,
        sizeValue,
        sizeType,
        sortOrder,
        colors,
        totalQty,
        availableQty,
      }) => {
        const variantColors = toColourRefs(colors);
        return {
          id,
          sizeValue,
          sizeType,
          label: toVariantLabel({
            sizeType,
            sizeValue,
            colours: variantColors,
          }),
          sortOrder,
          colors: variantColors,
          totalQty,
          availableQty,
          outQty: totalQty - availableQty,
        };
      },
    )
    .sort(byVariantOrder);
  return {
    id: model.id,
    name: model.name,
    category: model.category,
    variants,
  };
}

// --- Reading -----------------------------------------------------------------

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

type ListingRow = {
  id: string;
  name: string;
  category: Category;
  // The same expression the order and the cursor use.
  sortKey: string;
  availableQty: number;
  matchedVariants: number;
};

function availabilityCondition(availability: AvailabilityFilter) {
  if (availability === "available") {
    return PrismaModule.sql`COALESCE(SUM(v."availableQty"), 0) > 0`;
  }
  if (availability === "sold-out") {
    return PrismaModule.sql`COUNT(v."id") > 0 AND COALESCE(SUM(v."availableQty"), 0) = 0`;
  }
  return null;
}

// One page of the list, read by the database in a single query. `take + 1`
// says whether another page exists; nothing counts the whole catalogue.
export async function readCataloguePage(
  client: PrismaClient,
  filters: CatalogueFilters,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageSlice<CatalogueListItem>> {
  const variantConditions: PrismaModule.Sql[] = [
    PrismaModule.sql`v."costumeModelId" = m."id"`,
    PrismaModule.sql`v."archivedAt" IS NULL`,
  ];
  if (filters.size !== null) {
    variantConditions.push(PrismaModule.sql`v."sizeValue" = ${filters.size}`);
  }
  if (filters.color !== null) {
    variantConditions.push(
      PrismaModule.sql`EXISTS (
        SELECT 1 FROM "VariantColor" vc
        WHERE vc."variantId" = v."id" AND vc."colourId" = ${filters.color}
      )`,
    );
  }

  const conditions: PrismaModule.Sql[] = [
    PrismaModule.sql`m."archivedAt" IS NULL`,
  ];
  if (filters.category !== null) {
    conditions.push(PrismaModule.sql`m."category"::text = ${filters.category}`);
  }
  const search = normalizeForSearch(filters.search);
  if (search !== "") {
    conditions.push(
      PrismaModule.sql`strpos(public.catalogue_name_key(m."name"), ${search}) > 0`,
    );
  }
  if (cursor !== null) {
    const key = String(cursor.key[0] ?? "");
    conditions.push(
      PrismaModule.sql`(
        public.catalogue_name_key(m."name") > ${key}
        OR (
          public.catalogue_name_key(m."name") = ${key}
          AND m."id" > ${cursor.id}
        )
      )`,
    );
  }

  // A chosen size or colour lists only the models that offer it; without one,
  // a model without an active variant stays listed, as it always did.
  const having: PrismaModule.Sql[] = [];
  if (filters.size !== null || filters.color !== null) {
    having.push(PrismaModule.sql`COUNT(v."id") > 0`);
  }
  const availability = availabilityCondition(filters.availability);
  if (availability !== null) {
    having.push(availability);
  }
  const havingClause =
    having.length === 0
      ? PrismaModule.empty
      : PrismaModule.sql`HAVING ${PrismaModule.join(having, " AND ")}`;

  const rows = await client.$queryRaw<ListingRow[]>(PrismaModule.sql`
    SELECT
      m."id",
      m."name",
      m."category",
      public.catalogue_name_key(m."name") AS "sortKey",
      COALESCE(SUM(v."availableQty"), 0)::int AS "availableQty",
      COUNT(v."id")::int AS "matchedVariants"
    FROM "CostumeModel" m
    LEFT JOIN "Variant" v ON ${PrismaModule.join(variantConditions, " AND ")}
    WHERE ${PrismaModule.join(conditions, " AND ")}
    GROUP BY m."id"
    ${havingClause}
    ORDER BY public.catalogue_name_key(m."name"), m."id"
    LIMIT ${pageSize + 1}
  `);

  const page = takePage(rows, pageSize, (row) => [row.sortKey]);
  return {
    items: page.items.map(
      ({ id, name, category, availableQty, matchedVariants }) => ({
        id,
        name,
        category,
        availableQty,
        soldOut: matchedVariants > 0 && availableQty === 0,
      }),
    ),
    nextCursor: page.nextCursor,
  };
}

// The pages the address says are loaded, read again from the top so a reload
// shows the same list with today's stock. Each page starts where the previous
// one ended, so an inserted row cannot shift the boundary.
export async function readCataloguePages(
  client: PrismaClient,
  filters: CatalogueFilters,
  pageCount: number,
  pageSize: number = defaultPageSize,
): Promise<CataloguePage> {
  let cursor: PageCursor | null = null;
  const items: CatalogueListItem[] = [];
  let pages = 0;
  let nextCursor: string | null = null;

  for (let index = 0; index < pageCount; index += 1) {
    const page = await readCataloguePage(client, filters, cursor, pageSize);
    items.push(...page.items);
    pages += 1;
    nextCursor = page.nextCursor;
    cursor = decodePageCursor(page.nextCursor, 1);
    if (cursor === null) {
      break;
    }
  }

  return { items, nextCursor, pages };
}

// --- Filter options ----------------------------------------------------------

// The sizes and colours the selects offer, read from the whole catalogue, not
// from the page on screen: a filter must stay usable for a model it would bring
// from another page.
export async function readCatalogueFilterOptions(
  client: PrismaClient,
): Promise<{ sizes: CatalogueSizeGroup[]; colours: ColourOption[] }> {
  const [sizeRows, colourRows] = await Promise.all([
    client.$queryRaw<{ sizeType: SizeType; sizeValue: string }[]>(
      PrismaModule.sql`
        SELECT DISTINCT v."sizeType", v."sizeValue"
        FROM "Variant" v
        JOIN "CostumeModel" m ON m."id" = v."costumeModelId"
        WHERE v."archivedAt" IS NULL
          AND m."archivedAt" IS NULL
          AND v."sizeType" <> 'COLOR'
          AND v."sizeValue" IS NOT NULL
      `,
    ),
    client.colour.findMany({
      where: {
        deactivatedAt: null,
        variants: {
          some: {
            variant: { archivedAt: null, costumeModel: { archivedAt: null } },
          },
        },
      },
      select: { id: true, name: true, hex: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
    }),
  ]);

  return {
    sizes: groupCatalogueSizes(sizeRows),
    colours: colourRows,
  };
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
  const color = colorSchema.safeParse(firstValue(input.color));
  const availability = firstValue(input.availability);
  const size = normalizeCostumeText(firstValue(input.size) ?? "").slice(0, 10);

  return {
    search: normalizeCostumeText(firstValue(input.q) ?? "").slice(0, 100),
    category: category.success ? category.data : null,
    size: size === "" ? null : size,
    color: color.success ? color.data : null,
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
    filters.color !== null ||
    filters.availability !== "all"
  );
}

// Search ignores case and accents, the way a coach types on a phone: « ete »
// finds « été ». Ligatures and curly apostrophes count as their plain letters.
// The same normalization is what `catalogue_name_key` gives the database, so
// the order and the search agree on what a name is.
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

function sameValue(a: string, b: string) {
  return a.toLocaleLowerCase("fr") === b.toLocaleLowerCase("fr");
}

// --- Sizes -------------------------------------------------------------------

// One entry per stored size value across the catalogue, grouped by type, in the
// order of each fixed list. A colour variant has no value and is left out: the
// colour filter is where it belongs.
export function groupCatalogueSizes(
  rows: readonly { sizeType: SizeType; sizeValue: string }[],
): CatalogueSizeGroup[] {
  const sizes = new Map<
    string,
    { value: string; label: string; sizeType: SizeType; rank: number }
  >();

  for (const { sizeType, sizeValue } of rows) {
    if (sizeType === "COLOR" || sizeValue === "") {
      continue;
    }
    const key = `${sizeType}:${sizeValue}`;
    if (!sizes.has(key)) {
      sizes.set(key, {
        value: sizeValue,
        label: sizeValueLabel(sizeType, sizeValue),
        sizeType,
        rank: sizeValueRank(sizeType, sizeValue),
      });
    }
  }

  return sizeTypeOrder
    .map((sizeType) => ({
      sizeType,
      sizes: [...sizes.values()]
        .filter((size) => size.sizeType === sizeType)
        .sort((a, b) => a.rank - b.rank || a.value.localeCompare(b.value, "fr"))
        .map(({ value, label }) => ({ value, label })),
    }))
    .filter((group) => group.sizes.length > 0);
}

// The size select can only show a value the catalogue has. A shared address may
// use another case, and a size that no longer exists is ignored instead of
// filtering the list while the select shows « Toutes les tailles ».
export function resolveCatalogueSize(
  sizes: CatalogueSizeGroup[],
  size: string | null,
): CatalogueSize | null {
  if (size === null) {
    return null;
  }
  for (const group of sizes) {
    const match = group.sizes.find(({ value }) => sameValue(value, size));
    if (match) {
      return { sizeType: group.sizeType, ...match };
    }
  }
  return null;
}

// --- Colours -----------------------------------------------------------------

// A shared address may name a colour that no active variant has: ignore it
// instead of filtering the list while the select shows « Toutes les couleurs ».
export function resolveCatalogueColor(
  offered: readonly ColourOption[],
  colorId: string | null,
): ColourOption | null {
  return colorId === null
    ? null
    : (offered.find(({ id }) => id === colorId) ?? null);
}
