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
  toVariantLabelFromRow,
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
  // The size alone, « 10 ans » or « Sans taille ».
  sizeLabel: string;
  // The colour the variant counts stock in: set only on an article that counts
  // by colour (docs/DECISIONS.md, 079).
  colour: { id: string; name: string; hex: string } | null;
  // What every screen calls the variant: its size, then its colour when it has
  // one. « 10 ans · Rouge », and only « Rouge » when the size is « Sans taille ».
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
  // The article counts its stock per colour (docs/DECISIONS.md, 079): a coach
  // chooses a colour, then a size.
  stockByColour: boolean;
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
  // The model's active colour names, in the list's order. On an article that
  // counts by colour, only those with stock left (docs/DECISIONS.md, 081).
  colours: string[];
  // The available quantity of the matching in-stock variants: those of the
  // chosen sizes, or every in-stock variant when no size is selected. Selected
  // colours require the model to have one of them, and on an article that counts
  // by colour they also keep only the variants of those colours
  // (docs/DECISIONS.md, 081 and 084).
  availableQty: number;
};

export type CatalogueFilters = {
  search: string;
  // The stable id of a category row.
  category: string | null;
  // Any of the chosen values matches; an empty list filters nothing
  // (docs/DECISIONS.md, 084).
  sizes: string[];
  // The stable ids of colour rows.
  colors: string[];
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
  "NONE",
];

const modelSelect = {
  id: true,
  name: true,
  category: { select: categoryFields },
  photoKey: true,
  stockByColour: true,
  colours: { select: { colour: { select: colourFields } } },
  variants: {
    where: { archivedAt: null },
    select: {
      id: true,
      ...variantLabelSelect,
      colour: { select: { id: true, name: true, hex: true } },
      sortOrder: true,
      totalQty: true,
      availableQty: true,
    },
  },
} satisfies Prisma.ArticleModelSelect;

type StoredModel = Prisma.ArticleModelGetPayload<{
  select: typeof modelSelect;
}>;

function byVariantOrder(a: CatalogueVariant, b: CatalogueVariant) {
  return a.sortOrder - b.sortOrder || compareVariantOrder(a, b);
}

function toModel(model: StoredModel): CatalogueModel {
  const variants = model.variants
    .map(({ colour, ...variant }) => ({
      id: variant.id,
      sizeValue: variant.sizeValue,
      sizeType: variant.sizeType,
      sizeLabel: sizeValueLabel(variant.sizeType, variant.sizeValue),
      colour,
      label: toVariantLabelFromRow({ ...variant, colour }),
      sortOrder: variant.sortOrder,
      totalQty: variant.totalQty,
      availableQty: variant.availableQty,
      outQty: variant.totalQty - variant.availableQty,
    }))
    .sort(byVariantOrder);
  return {
    id: model.id,
    name: model.name,
    category: toCategoryRef(model.category),
    photoKey: model.photoKey,
    colours: toColourRefs(model.colours),
    stockByColour: model.stockByColour,
    variants,
  };
}

// --- Reading -----------------------------------------------------------------

// An archived model, like an unknown one, has no page.
export async function readCatalogueModel(
  client: PrismaClient,
  articleModelId: string,
): Promise<CatalogueModel | null> {
  const model = await client.articleModel.findUnique({
    where: { id: articleModelId },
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
    stockByColour: model.stockByColour,
    variants: model.variants,
  });
}

// The colours the article screen names under the title. An article that counts
// by colour names only those with stock left, as its card does; the colour
// choice below still shows the sold-out ones (docs/DECISIONS.md, 081).
export function headerColours({
  colours,
  stockByColour,
  variants,
}: Pick<
  CatalogueModel,
  "colours" | "stockByColour" | "variants"
>): ColourRef[] {
  if (!stockByColour) {
    return colours;
  }
  const inStock = new Set(
    variants
      .filter(({ availableQty }) => availableQty > 0)
      .map(({ colour }) => colour?.id),
  );
  return colours.filter(({ id }) => inStock.has(id));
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
};

// The active colours of a row, read with the row. The list shows them beside
// the name, so a card never needs a query of its own. An article that counts by
// colour lists only the colours a variant has stock in, whatever the size
// filter: the rule of the colour options (docs/DECISIONS.md, 081).
const listingColours = PrismaModule.sql`COALESCE((
  SELECT json_agg(c."name" ORDER BY c."sortOrder", c."name", c."id")
  FROM "ArticleModelColour" cmc
  JOIN "Colour" c ON c."id" = cmc."colourId"
  WHERE cmc."articleModelId" = m."id" AND c."deactivatedAt" IS NULL
    AND (NOT m."stockByColour" OR EXISTS (
      SELECT 1 FROM "ArticleVariant" cv
      WHERE cv."articleModelId" = m."id"
        AND cv."colourId" = c."id"
        AND cv."archivedAt" IS NULL
        AND cv."availableQty" > 0
    ))
), '[]'::json) AS "colours"`;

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
  };
}

// The filters as SQL, shared by the page read and the result count so the
// count on the filter sheet can never disagree with the list it opens.
function listingConditions(
  filters: CatalogueFilters,
  cursor: PageCursor | null,
) {
  // Sold-out sizes are never read for the list: only active variants with
  // stock left join a model, so a model with no such variant is not listed.
  const variantConditions: PrismaModule.Sql[] = [
    PrismaModule.sql`v."articleModelId" = m."id"`,
    PrismaModule.sql`v."archivedAt" IS NULL`,
    PrismaModule.sql`v."availableQty" > 0`,
  ];
  if (filters.sizes.length > 0) {
    variantConditions.push(
      PrismaModule.sql`v."sizeValue" IN (${PrismaModule.join(filters.sizes)})`,
    );
  }

  const conditions: PrismaModule.Sql[] = [
    PrismaModule.sql`m."archivedAt" IS NULL`,
  ];
  if (filters.colors.length > 0) {
    // A colour belongs to the model, whatever its sizes: the model must have
    // one of the chosen colours, and the stock counts the in-stock variants that
    // match the size filter, if any (docs/DECISIONS.md, 045 and 084). An
    // article that counts its stock by colour needs stock in one of those
    // colours, and in that colour and a chosen size when both are filtered
    // (docs/DECISIONS.md, 081). `EXISTS` keeps a model with several of the
    // colours to one row per variant, so no stock is counted twice.
    const chosen = PrismaModule.join(filters.colors);
    variantConditions.push(
      PrismaModule.sql`(NOT m."stockByColour" OR v."colourId" IN (${chosen}))`,
    );
    conditions.push(
      PrismaModule.sql`EXISTS (
        SELECT 1 FROM "ArticleModelColour" cmc
        WHERE cmc."articleModelId" = m."id" AND cmc."colourId" IN (${chosen})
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

  return { variantConditions, conditions };
}

// The rows of a page, read by the database in a single query. `take + 1` rows
// say whether another page exists; nothing counts the whole catalogue.
async function readListingRows(
  client: PrismaClient,
  filters: CatalogueFilters,
  cursor: PageCursor | null,
  take: number,
): Promise<ListingRow[]> {
  const { variantConditions, conditions } = listingConditions(filters, cursor);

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
      SUM(v."availableQty")::int AS "availableQty"
    FROM "ArticleModel" m
    JOIN "ArticleCategory" c ON c."id" = m."categoryId"
    JOIN "ArticleVariant" v ON ${PrismaModule.join(variantConditions, " AND ")}
    WHERE ${PrismaModule.join(conditions, " AND ")}
    GROUP BY m."id", c."id"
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
  const { variantConditions, conditions } = listingConditions(filters, null);
  const rows = await client.$queryRaw<{ count: number }[]>(PrismaModule.sql`
    SELECT COUNT(*)::int AS "count"
    FROM (
      SELECT m."id"
      FROM "ArticleModel" m
      JOIN "ArticleVariant" v ON ${PrismaModule.join(variantConditions, " AND ")}
      WHERE ${PrismaModule.join(conditions, " AND ")}
      GROUP BY m."id"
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
        FROM "ArticleVariant" v
        JOIN "ArticleModel" m ON m."id" = v."articleModelId"
        WHERE v."archivedAt" IS NULL
          AND m."archivedAt" IS NULL
          AND v."availableQty" > 0
      `,
    ),
    // Colours belong to the model: the active ones of the models the list can
    // show. A model that counts by colour shows a colour only while a variant
    // in that colour has stock (docs/DECISIONS.md, 081); any other model, while
    // one of its sizes has.
    client.$queryRaw<ColourOption[]>(PrismaModule.sql`
      SELECT c."id", c."name", c."hex", c."sortOrder"
      FROM "Colour" c
      WHERE c."deactivatedAt" IS NULL
        AND EXISTS (
          SELECT 1
          FROM "ArticleModelColour" mc
          JOIN "ArticleModel" m ON m."id" = mc."articleModelId"
          WHERE mc."colourId" = c."id"
            AND m."archivedAt" IS NULL
            AND EXISTS (
              SELECT 1 FROM "ArticleVariant" v
              WHERE v."articleModelId" = m."id"
                AND v."archivedAt" IS NULL
                AND v."availableQty" > 0
                AND (NOT m."stockByColour" OR v."colourId" = c."id")
            )
        )
      ORDER BY c."sortOrder", c."name", c."id"
    `),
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

// The most values one filter reads from an address or from the browser, far
// above what the catalogue offers.
export const maxFilterValues = 100;

// The values of a parameter the address may repeat, once each.
function listValues(
  value: string | string[] | undefined,
  toValue: (raw: string) => string | null,
): string[] {
  const values = [value ?? []]
    .flat()
    .map(toValue)
    .filter((item) => item !== null);
  return [...new Set(values)].slice(0, maxFilterValues);
}

// An invalid value is ignored rather than refused: a link shared with an old
// category (`?category=TOP`) must still open the catalogue.
export function parseCatalogueFilters(
  input: CatalogueFiltersInput,
): CatalogueFilters {
  const category = categorySchema.safeParse(firstListValue(input.category));

  return {
    search: normalizeNameText(firstListValue(input.q) ?? "").slice(0, 100),
    category: category.success ? category.data : null,
    sizes: listValues(
      input.size,
      (raw) => normalizeNameText(raw).slice(0, 10) || null,
    ),
    colors: listValues(
      input.color,
      (raw) => colorSchema.safeParse(raw).data ?? null,
    ),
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

// The size controls can only show values the catalogue has. A shared address may
// use another case, and a size that no longer exists is ignored, on its own,
// instead of filtering the list without a control saying so. The answer keeps
// the filter's order, whatever the address's.
export function resolveCatalogueSizes(
  offered: CatalogueSizeGroup[],
  requested: readonly string[],
): CatalogueSize[] {
  return offered.flatMap(({ sizeType, sizes }) =>
    sizes
      .filter(({ value }) => requested.some((size) => sameValue(value, size)))
      .map((size) => ({ sizeType, ...size })),
  );
}

// --- Colours -----------------------------------------------------------------

// A shared address may name a colour that no active model has: ignore that one
// instead of filtering the list without a control saying so. The answer keeps
// the filter's order.
export function resolveCatalogueColors(
  offered: readonly ColourOption[],
  requested: readonly string[],
): ColourOption[] {
  return offered.filter(({ id }) => requested.includes(id));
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

// --- The catalogue screen ----------------------------------------------------

// What the catalogue screen reads, at request time: the filter options and the
// pages the address says are loaded. Each size, colour or category in the address
// is checked against the options before the list is read, so a value no longer
// offered is ignored and the list and the controls agree. Without one, neither
// read needs the other and both start together.
export async function readCatalogueScreen(
  client: PrismaClient,
  requested: CatalogueFilters,
  pageCount: number,
) {
  const resolve = ({
    sizes,
    colours,
    categories,
  }: Awaited<ReturnType<typeof readCatalogueFilterOptions>>) => {
    const chosenSizes = resolveCatalogueSizes(sizes, requested.sizes);
    const chosenColours = resolveCatalogueColors(colours, requested.colors);
    const category = resolveCatalogueCategory(categories, requested.category);
    const filters: CatalogueFilters = {
      ...requested,
      sizes: chosenSizes.map(({ value }) => value),
      colors: chosenColours.map(({ id }) => id),
      category: category?.id ?? null,
    };
    // What a card says its count is about: a filter with several values is not
    // named (docs/DECISIONS.md, 084).
    return {
      filters,
      sizeLabel: chosenSizes.length === 1 ? chosenSizes[0].label : null,
      colourName: chosenColours.length === 1 ? chosenColours[0].name : null,
    };
  };

  if (
    requested.sizes.length === 0 &&
    requested.colors.length === 0 &&
    requested.category === null
  ) {
    const [options, page] = await Promise.all([
      readCatalogueFilterOptions(client),
      readCataloguePages(client, requested, pageCount),
    ]);
    return { ...options, ...resolve(options), page };
  }

  const options = await readCatalogueFilterOptions(client);
  const selection = resolve(options);
  const page = await readCataloguePages(client, selection.filters, pageCount);
  return { ...options, ...selection, page };
}
