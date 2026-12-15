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
import type { SizeType } from "@/generated/prisma/enums";
import { categorySchema, colorSchema } from "@/lib/catalogue/catalogue-schemas";
import type { CategoryRef } from "@/lib/catalogue/categories";
import {
  categoryFields,
  listActiveCategories,
  toCategoryRef,
} from "@/lib/catalogue/category-list";
import type { ColourOption, ColourRef } from "@/lib/catalogue/colors";
import {
  colourFields,
  compareVariantOrder,
  sizeValueLabel,
  sizeValueRank,
  toColourRefs,
  variantLabel,
  variantLabelSelect,
} from "@/lib/catalogue/sizes";
import { normalizeNameText } from "@/lib/core/name-text";
import {
  defaultPageSize,
  encodePageCursor,
  firstListValue,
  type PageCursor,
  type PageSlice,
  readLimit,
  takePage,
} from "@/lib/core/pagination";

export type CatalogueVariant = {
  id: string;
  // The stored value of the fixed list.
  sizeValue: string;
  sizeType: SizeType;
  // The French label derived from the value.
  label: string;
  sortOrder: number;
  totalQty: number;
  availableQty: number;
  // What is reserved or checked out.
  outQty: number;
};

export type CatalogueModel = {
  id: string;
  name: string;
  // The model's category as the screens show it: the row's current name and
  // symbol, never a stored label (docs/DECISIONS.md, 067).
  category: CategoryRef;
  // The key of the model's photo, or null when it has none.
  photoKey: string | null;
  // The model's colours in the list's order, deactivated ones included.
  colours: ColourRef[];
  variants: CatalogueVariant[];
};

// A model as the list shows it: what the card needs, and nothing else. The
// variants stay out of the list, which keeps a page small.
export type CatalogueListItem = {
  id: string;
  name: string;
  category: CategoryRef;
  // The list shows the thumbnail at this key; null means no photo.
  photoKey: string | null;
  // The model's active colour names, in the list's order.
  colours: string[];
  // The matching variants' availability: those of the chosen size, or every
  // active variant when no size is selected; a selected colour only requires
  // the model to have it.
  availableQty: number;
  soldOut: boolean;
};

export type AvailabilityFilter = "all" | "available" | "sold-out";

export type CatalogueFilters = {
  search: string;
  // The stable id of a category row.
  category: string | null;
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
];

const modelSelect = {
  id: true,
  name: true,
  category: { select: categoryFields },
  photoKey: true,
  colours: { select: { colour: { select: colourFields } } },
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
    .map(({ id, sizeValue, sizeType, sortOrder, totalQty, availableQty }) => ({
      id,
      sizeValue,
      sizeType,
      label: variantLabel({ sizeType, sizeValue }),
      sortOrder,
      totalQty,
      availableQty,
      outQty: totalQty - availableQty,
    }))
    .sort(byVariantOrder);
  return {
    id: model.id,
    name: model.name,
    category: toCategoryRef(model.category),
    photoKey: model.photoKey,
    colours: toColourRefs(model.colours),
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
    photoKey: model.photoKey,
    colours: model.colours,
    variants: model.variants,
  });
}

type ListingRow = {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  categorySymbol: string;
  categorySortOrder: number;
  categoryDeactivatedAt: Date | null;
  photoKey: string | null;
  colours: string[];
  // The same expression the order and the cursor use.
  sortKey: string;
  availableQty: number;
  matchedVariants: number;
};

// The active colours of a row, read with the row. The list shows them beside
// the name, so a card never needs a query of its own.
const listingColours = PrismaModule.sql`COALESCE((
  SELECT json_agg(c."name" ORDER BY c."sortOrder", c."name", c."id")
  FROM "CostumeModelColour" cmc
  JOIN "Colour" c ON c."id" = cmc."colourId"
  WHERE cmc."costumeModelId" = m."id" AND c."deactivatedAt" IS NULL
), '[]'::json) AS "colours"`;

function availabilityCondition(availability: AvailabilityFilter) {
  if (availability === "available") {
    return PrismaModule.sql`COALESCE(SUM(v."availableQty"), 0) > 0`;
  }
  if (availability === "sold-out") {
    return PrismaModule.sql`COUNT(v."id") > 0 AND COALESCE(SUM(v."availableQty"), 0) = 0`;
  }
  return null;
}

function toListItem({
  id,
  name,
  categoryId,
  categoryName,
  categorySymbol,
  categorySortOrder,
  categoryDeactivatedAt,
  photoKey,
  colours,
  availableQty,
  matchedVariants,
}: ListingRow): CatalogueListItem {
  return {
    id,
    name,
    category: toCategoryRef({
      id: categoryId,
      name: categoryName,
      symbol: categorySymbol,
      sortOrder: categorySortOrder,
      deactivatedAt: categoryDeactivatedAt,
    }),
    photoKey,
    colours,
    availableQty,
    soldOut: matchedVariants > 0 && availableQty === 0,
  };
}

// The filters as SQL, shared by the page read and the result count so the
// count on the filter sheet can never disagree with the list it opens.
function listingConditions(
  filters: CatalogueFilters,
  cursor: PageCursor | null,
) {
  const variantConditions: PrismaModule.Sql[] = [
    PrismaModule.sql`v."costumeModelId" = m."id"`,
    PrismaModule.sql`v."archivedAt" IS NULL`,
  ];
  if (filters.size !== null) {
    variantConditions.push(PrismaModule.sql`v."sizeValue" = ${filters.size}`);
  }

  const conditions: PrismaModule.Sql[] = [
    PrismaModule.sql`m."archivedAt" IS NULL`,
  ];
  if (filters.color !== null) {
    // A colour belongs to the model, whatever its sizes: the model must have
    // it, and the availability below counts the variants that match the size
    // filter, if any (docs/DECISIONS.md, 045).
    conditions.push(
      PrismaModule.sql`EXISTS (
        SELECT 1 FROM "CostumeModelColour" cmc
        WHERE cmc."costumeModelId" = m."id" AND cmc."colourId" = ${filters.color}
      )`,
    );
  }
  if (filters.category !== null) {
    conditions.push(PrismaModule.sql`m."categoryId" = ${filters.category}`);
  }
  if (filters.search !== "") {
    // The search term goes through `catalogue_name_key` too, the function the
    // order uses: a typed name can never disagree with the key it is compared
    // against (docs/DECISIONS.md, 044).
    conditions.push(
      PrismaModule.sql`strpos(
        public.catalogue_name_key(m."name"),
        public.catalogue_name_key(${filters.search})
      ) > 0`,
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

  // A chosen size lists only the models that offer it; a chosen colour only
  // requires the model to have it, whether or not it still has a size. Without
  // either, a model without an active variant stays listed, as it always did.
  const having: PrismaModule.Sql[] = [];
  if (filters.size !== null) {
    having.push(PrismaModule.sql`COUNT(v."id") > 0`);
  }
  const availability = availabilityCondition(filters.availability);
  if (availability !== null) {
    having.push(availability);
  }
  return {
    variantConditions,
    conditions,
    havingClause:
      having.length === 0
        ? PrismaModule.empty
        : PrismaModule.sql`HAVING ${PrismaModule.join(having, " AND ")}`,
  };
}

// The rows of a page, read by the database in a single query. `take + 1` rows
// say whether another page exists; nothing counts the whole catalogue.
async function readListingRows(
  client: PrismaClient,
  filters: CatalogueFilters,
  cursor: PageCursor | null,
  take: number,
): Promise<ListingRow[]> {
  const { variantConditions, conditions, havingClause } = listingConditions(
    filters,
    cursor,
  );

  return client.$queryRaw<ListingRow[]>(PrismaModule.sql`
    SELECT
      m."id",
      m."name",
      c."id" AS "categoryId",
      c."name" AS "categoryName",
      c."symbol" AS "categorySymbol",
      c."sortOrder" AS "categorySortOrder",
      c."deactivatedAt" AS "categoryDeactivatedAt",
      m."photoKey",
      ${listingColours},
      public.catalogue_name_key(m."name") AS "sortKey",
      COALESCE(SUM(v."availableQty"), 0)::int AS "availableQty",
      COUNT(v."id")::int AS "matchedVariants"
    FROM "CostumeModel" m
    JOIN "CostumeCategory" c ON c."id" = m."categoryId"
    LEFT JOIN "Variant" v ON ${PrismaModule.join(variantConditions, " AND ")}
    WHERE ${PrismaModule.join(conditions, " AND ")}
    GROUP BY m."id", c."id"
    ${havingClause}
    ORDER BY public.catalogue_name_key(m."name"), m."id"
    LIMIT ${readLimit(take)}
  `);
}

// How many models the filters match, read from the database when the filter
// sheet asks. The sheet shows this count on its apply button, so a coach knows
// what a filter opens before applying it (docs/DECISIONS.md, 044 and 057).
export async function countCatalogueModels(
  client: PrismaClient,
  filters: CatalogueFilters,
): Promise<number> {
  const { variantConditions, conditions, havingClause } = listingConditions(
    filters,
    null,
  );
  const rows = await client.$queryRaw<{ count: number }[]>(PrismaModule.sql`
    SELECT COUNT(*)::int AS "count"
    FROM (
      SELECT m."id"
      FROM "CostumeModel" m
      LEFT JOIN "Variant" v ON ${PrismaModule.join(variantConditions, " AND ")}
      WHERE ${PrismaModule.join(conditions, " AND ")}
      GROUP BY m."id"
      ${havingClause}
    ) matched
  `);
  return rows[0]?.count ?? 0;
}

// One page of the list.
export async function readCataloguePage(
  client: PrismaClient,
  filters: CatalogueFilters,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageSlice<CatalogueListItem>> {
  const rows = await readListingRows(client, filters, cursor, pageSize);
  const page = takePage(rows, pageSize, (row) => [row.sortKey]);
  return {
    items: page.items.map(toListItem),
    nextCursor: page.nextCursor,
  };
}

// The pages the address says are loaded, read again from the top so a reload
// shows the same list with today's stock (docs/DECISIONS.md, 021). One query
// brings them all, so a return to a long list costs one round trip, not one per
// page, and every row comes from the same snapshot.
export async function readCataloguePages(
  client: PrismaClient,
  filters: CatalogueFilters,
  pageCount: number,
  pageSize: number = defaultPageSize,
): Promise<CataloguePage> {
  const take = pageSize * pageCount;
  const rows = await readListingRows(client, filters, null, take);
  const shown = rows.slice(0, take);
  const items = shown.map(toListItem);
  const last = shown.at(-1);
  return {
    items,
    nextCursor:
      rows.length > take && last
        ? encodePageCursor({ key: [last.sortKey], id: last.id })
        : null,
    pages: Math.max(1, Math.ceil(items.length / pageSize)),
  };
}

// --- Filter options ----------------------------------------------------------

// The sizes, colours and categories the selects offer, read from the whole
// catalogue, not from the page on screen: a filter must stay usable for a model
// it would bring from another page.
export async function readCatalogueFilterOptions(
  client: PrismaClient,
): Promise<{
  sizes: CatalogueSizeGroup[];
  colours: ColourOption[];
  categories: CategoryRef[];
}> {
  const [sizeRows, colourRows, categories] = await Promise.all([
    client.$queryRaw<{ sizeType: SizeType; sizeValue: string }[]>(
      PrismaModule.sql`
        SELECT DISTINCT v."sizeType", v."sizeValue"
        FROM "Variant" v
        JOIN "CostumeModel" m ON m."id" = v."costumeModelId"
        WHERE v."archivedAt" IS NULL
          AND m."archivedAt" IS NULL
      `,
    ),
    // Colours belong to the model: the active ones of the active models are
    // offered, whether or not the model still has an active size.
    client.colour.findMany({
      where: {
        deactivatedAt: null,
        models: { some: { costumeModel: { archivedAt: null } } },
      },
      select: { id: true, name: true, hex: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
    }),
    // The categories are a list admins keep: every active one is offered, in
    // its order, whatever the catalogue holds (docs/DECISIONS.md, 067).
    listActiveCategories(client),
  ]);

  return {
    sizes: groupCatalogueSizes(sizeRows),
    colours: colourRows,
    categories,
  };
}

// --- Filters -----------------------------------------------------------------

// An invalid value is ignored rather than refused: a link shared with an old
// category (`?category=TOP`) must still open the catalogue.
export function parseCatalogueFilters(
  input: CatalogueFiltersInput,
): CatalogueFilters {
  const category = categorySchema.safeParse(firstListValue(input.category));
  const color = colorSchema.safeParse(firstListValue(input.color));
  const availability = firstListValue(input.availability);
  const size = normalizeNameText(firstListValue(input.size) ?? "").slice(0, 10);

  return {
    search: normalizeNameText(firstListValue(input.q) ?? "").slice(0, 100),
    category: category.success ? category.data : null,
    size: size === "" ? null : size,
    color: color.success ? color.data : null,
    availability:
      availability === "available" || availability === "sold-out"
        ? availability
        : "all",
  };
}

function sameValue(a: string, b: string) {
  return a.toLocaleLowerCase("fr") === b.toLocaleLowerCase("fr");
}

// --- Sizes -------------------------------------------------------------------

// One entry per stored size value across the catalogue, grouped by type, in the
// order of each fixed list.
export function groupCatalogueSizes(
  rows: readonly { sizeType: SizeType; sizeValue: string }[],
): CatalogueSizeGroup[] {
  const sizes = new Map<
    string,
    { value: string; label: string; sizeType: SizeType; rank: number }
  >();

  for (const { sizeType, sizeValue } of rows) {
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

// A shared address may name a colour that no active model has: ignore it
// instead of filtering the list while the select shows « Toutes les couleurs ».
export function resolveCatalogueColor(
  offered: readonly ColourOption[],
  colorId: string | null,
): ColourOption | null {
  return colorId === null
    ? null
    : (offered.find(({ id }) => id === colorId) ?? null);
}

// --- Categories ---------------------------------------------------------------

// A shared address may name a category that is no longer offered: ignore it
// instead of filtering the list while the chips show « Tous »
// (docs/DECISIONS.md, 067).
export function resolveCatalogueCategory(
  offered: readonly CategoryRef[],
  categoryId: string | null,
): CategoryRef | null {
  return categoryId === null
    ? null
    : (offered.find(({ id }) => id === categoryId) ?? null);
}
