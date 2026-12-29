// The rules for managing the article catalogue (docs/DECISIONS.md, 012 and
// 028; "Stock rules" in docs/TECHNICAL_PLAN.md). Server only. The Server
// Actions check the session, the role and validate the input before calling
// these functions.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { SizeType } from "@/generated/prisma/enums";
import { categorySchema } from "@/lib/catalogue/catalogue-schemas";
import type { CategoryRef } from "@/lib/catalogue/categories";
import { categoryFields, toCategoryRef } from "@/lib/catalogue/category-list";
import type { ColourRef } from "@/lib/catalogue/colors";
import {
  colourFields,
  compareVariantOrder,
  toColourRefs,
  toVariantLabelFromRow,
  variantLabel,
  variantLabelSelect,
} from "@/lib/catalogue/sizes";
import { variantColourProblem } from "@/lib/catalogue/variant-colour";
import { normalizeNameText } from "@/lib/core/name-text";
import {
  defaultPageSize,
  firstListValue,
  type PageBatch,
  type PageCursor,
  parseListSearch,
  readLimit,
  takePageBatch,
} from "@/lib/core/pagination";

type Client = PrismaClient | Prisma.TransactionClient;

export type ModelSummary = {
  id: string;
  name: string;
  // The model's category as the screens show it: the row's current name and
  // symbol, never a stored label (docs/DECISIONS.md, 067).
  category: CategoryRef;
  // The key of the model's photo, or null when it has none.
  photoKey: string | null;
  // The model's colours in the list's order, deactivated ones included.
  colours: ColourRef[];
  // Its stock is counted per size and colour (docs/DECISIONS.md, 079).
  stockByColour: boolean;
  archived: boolean;
};

export type VariantSummary = {
  id: string;
  // The stored value of the fixed list of its type.
  sizeValue: string;
  sizeType: SizeType;
  // The French label derived from the value.
  label: string;
  sortOrder: number;
  totalQty: number;
  availableQty: number;
  // What is reserved or checked out: total minus available.
  outQty: number;
  archived: boolean;
};

// What the admin list shows of a model: its active sizes and their stock. The
// detail has the variants themselves; the list reads one aggregate per page.
export type ModelListItem = ModelSummary & {
  variantCount: number;
  totalQty: number;
  availableQty: number;
};

export type ModelDetails = ModelSummary & { variants: VariantSummary[] };

const modelFields = {
  id: true,
  name: true,
  category: { select: categoryFields },
  photoKey: true,
  stockByColour: true,
  archivedAt: true,
  colours: { select: { colour: { select: colourFields } } },
} satisfies Prisma.ArticleModelSelect;

const variantFields = {
  id: true,
  ...variantLabelSelect,
  sortOrder: true,
  totalQty: true,
  availableQty: true,
  archivedAt: true,
} satisfies Prisma.VariantSelect;

type StoredModel = Prisma.ArticleModelGetPayload<{
  select: typeof modelFields;
}>;
type StoredVariant = Prisma.VariantGetPayload<{ select: typeof variantFields }>;

function toModel(model: StoredModel): ModelSummary {
  const { id, name, category, photoKey, stockByColour, archivedAt, colours } =
    model;
  return {
    id,
    name,
    category: toCategoryRef(category),
    photoKey,
    colours: toColourRefs(colours),
    stockByColour,
    archived: archivedAt !== null,
  };
}

function toVariant(variant: StoredVariant): VariantSummary {
  const {
    id,
    sizeValue,
    sizeType,
    sortOrder,
    totalQty,
    availableQty,
    archivedAt,
  } = variant;
  return {
    id,
    sizeValue,
    sizeType,
    label: toVariantLabelFromRow(variant),
    sortOrder,
    totalQty,
    availableQty,
    outQty: totalQty - availableQty,
    archived: archivedAt !== null,
  };
}

// --- Reading a page -----------------------------------------------------------

export type ModelStateFilter = "all" | "active" | "archived";

export type ModelFilters = {
  search: string;
  // The stable id of a category row.
  category: string | null;
  state: ModelStateFilter;
};

export type ModelFiltersInput = {
  [key: string]: string | string[] | undefined;
};

// An invalid value is ignored rather than refused: a shared link with an old
// category (`?category=TOP`) still opens the list. The page resolves the id
// against the active categories, the way the coach catalogue resolves a colour.
export function parseModelFilters(input: ModelFiltersInput): ModelFilters {
  const category = categorySchema.safeParse(firstListValue(input.category));
  const state = firstListValue(input.state);
  return {
    search: parseListSearch(input.q),
    category: category.success ? category.data : null,
    // Active models only unless the address asks otherwise
    // (docs/DECISIONS.md, 050): an admin list never loads the archived ones by
    // default.
    state:
      state === "all" || state === "archived" ? state : ("active" as const),
  };
}

// The category the list filters on, as the chips offer it: an id no active
// category has is ignored, so the list opens unfiltered.
export function resolveModelCategory(
  categories: readonly CategoryRef[],
  categoryId: string | null,
) {
  return categoryId === null
    ? null
    : (categories.find(({ id }) => id === categoryId) ?? null);
}

export function hasActiveModelFilters(filters: ModelFilters) {
  return (
    filters.search !== "" ||
    filters.category !== null ||
    filters.state !== "active"
  );
}

type ModelIdRow = { id: string; sortKey: string };

async function readModelIdRows(
  client: Client,
  filters: ModelFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions: Prisma.Sql[] = [];
  if (filters.state === "active") {
    conditions.push(Prisma.sql`m."archivedAt" IS NULL`);
  } else if (filters.state === "archived") {
    conditions.push(Prisma.sql`m."archivedAt" IS NOT NULL`);
  }
  if (filters.search !== "") {
    conditions.push(Prisma.sql`strpos(
      public."catalogue_name_key"(m."name"),
      public."catalogue_name_key"(${filters.search})
    ) > 0`);
  }
  if (filters.category !== null) {
    conditions.push(Prisma.sql`m."categoryId" = ${filters.category}`);
  }
  if (cursor !== null) {
    const key = String(cursor.key[0] ?? "");
    conditions.push(Prisma.sql`(
      public."catalogue_name_key"(m."name") > ${key}
      OR (
        public."catalogue_name_key"(m."name") = ${key}
        AND m."id" > ${cursor.id}
      )
    )`);
  }
  return client.$queryRaw<ModelIdRow[]>(Prisma.sql`
    SELECT m."id", public."catalogue_name_key"(m."name") AS "sortKey"
    FROM "ArticleModel" m
    ${conditions.length === 0 ? Prisma.empty : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`}
    ORDER BY public."catalogue_name_key"(m."name"), m."id"
    LIMIT ${take}
  `);
}

// The admin catalogue, one page at a time: active models unless the address
// asks for the archived ones or all of them, and applied by the query so an
// unrequested state is never read (docs/DECISIONS.md, 050).
export async function readModelPages(
  client: Client,
  filters: ModelFilters,
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageBatch<ModelListItem>> {
  const take = pageSize * pageCount;
  const ids = await readModelIdRows(client, filters, cursor, readLimit(take));
  const modelIds = ids.map(({ id }) => id);
  const [rows, stock] = await Promise.all([
    client.articleModel.findMany({
      where: { id: { in: modelIds } },
      select: modelFields,
    }),
    // One aggregate for the whole page: the list never counts the catalogue
    // (docs/DECISIONS.md, 044). Archived sizes are not offered, so they are
    // not counted.
    client.variant.groupBy({
      by: ["articleModelId"],
      where: { articleModelId: { in: modelIds }, archivedAt: null },
      _count: { _all: true },
      _sum: { totalQty: true, availableQty: true },
    }),
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const stockById = new Map(
    stock.map((entry) => [entry.articleModelId, entry]),
  );
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [row.sortKey]);
  return {
    items: page.items.flatMap(({ id }) => {
      const row = byId.get(id);
      if (!row) {
        return [];
      }
      const entry = stockById.get(id);
      return [
        {
          ...toModel(row),
          variantCount: entry?._count._all ?? 0,
          totalQty: entry?._sum.totalQty ?? 0,
          availableQty: entry?._sum.availableQty ?? 0,
        },
      ];
    }),
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

export type VariantStateFilter = "all" | "active" | "archived";

export function parseVariantState(
  input: string | string[] | undefined,
): VariantStateFilter {
  const state = firstListValue(input);
  // Active sizes only unless the address asks otherwise: an admin list never
  // loads the archived ones by default (docs/DECISIONS.md, 050).
  return state === "all" || state === "archived" ? state : "active";
}

// The order a new size starts at, read from every size of the model: the list
// on screen may hide the archived ones.
export async function nextVariantSortOrder(
  client: Client,
  articleModelId: string,
) {
  const highest = await client.variant.aggregate({
    where: { articleModelId },
    _max: { sortOrder: true },
  });
  return (highest._max.sortOrder ?? -1) + 1;
}

export async function findModel(
  client: Client,
  articleModelId: string,
  variantState: VariantStateFilter = "active",
): Promise<ModelDetails | null> {
  const model = await client.articleModel.findUnique({
    where: { id: articleModelId },
    select: {
      ...modelFields,
      variants: {
        where:
          variantState === "all"
            ? undefined
            : variantState === "archived"
              ? { archivedAt: { not: null } }
              : { archivedAt: null },
        select: variantFields,
      },
    },
  });
  if (!model) {
    return null;
  }
  const variants = model.variants
    .map(toVariant)
    .sort((a, b) => a.sortOrder - b.sortOrder || compareVariantOrder(a, b));
  return { ...toModel(model), variants };
}

// --- Models ------------------------------------------------------------------

// The ids a model may carry: every active colour, plus the deactivated ones it
// already has, so an admin can keep or remove them but not add a new one. The
// rows are locked FOR SHARE: a deactivation waits for the write, and one that
// committed while the write waited is seen here, so a colour deactivated in the
// meantime cannot be added (docs/DECISIONS.md, 036).
export async function unavailableColourIds(
  client: Client,
  colourIds: string[],
  articleModelId?: string,
) {
  if (colourIds.length === 0) {
    return [];
  }
  const ids = Prisma.join(colourIds);
  const allowed = await (articleModelId === undefined
    ? client.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Colour"
        WHERE "id" IN (${ids}) AND "deactivatedAt" IS NULL
        FOR SHARE`
    : client.$queryRaw<{ id: string }[]>`
        SELECT "c"."id" AS "id" FROM "Colour" "c"
        WHERE "c"."id" IN (${ids})
          AND (
            "c"."deactivatedAt" IS NULL
            OR EXISTS (
              SELECT 1 FROM "ArticleModelColour" "mc"
              WHERE "mc"."articleModelId" = ${articleModelId}
                AND "mc"."colourId" = "c"."id"
            )
          )
        FOR SHARE OF "c"`);
  const allowedIds = new Set(allowed.map(({ id }) => id));
  return colourIds.filter((id) => !allowedIds.has(id));
}

// The id a model may carry: an active category, plus, for an edit, the
// deactivated one the model already has, so an admin can keep or leave it but
// never newly choose it (docs/DECISIONS.md, 067). The row is locked FOR SHARE:
// a deactivation waits for the write, and one that committed while the write
// waited is seen here.
async function categoryUnavailable(
  client: Prisma.TransactionClient,
  categoryId: string,
  articleModelId?: string,
) {
  const allowed = await (articleModelId === undefined
    ? client.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "ArticleCategory"
        WHERE "id" = ${categoryId} AND "deactivatedAt" IS NULL
        FOR SHARE`
    : client.$queryRaw<{ id: string }[]>`
        SELECT "c"."id" AS "id" FROM "ArticleCategory" "c"
        WHERE "c"."id" = ${categoryId}
          AND (
            "c"."deactivatedAt" IS NULL
            OR "c"."id" = (
              SELECT "m"."categoryId" FROM "ArticleModel" "m"
              WHERE "m"."id" = ${articleModelId}
            )
          )
        FOR SHARE OF "c"`);
  return allowed.length === 0;
}

export async function addModel(
  client: PrismaClient,
  {
    name,
    category,
    colors = [],
  }: { name: string; category: string; colors?: string[] },
) {
  return client.$transaction(async (tx) => {
    if (await categoryUnavailable(tx, category)) {
      return { status: "category-unavailable" as const };
    }
    if ((await unavailableColourIds(tx, colors)).length > 0) {
      return { status: "color-unavailable" as const };
    }
    const model = await tx.articleModel.create({
      data: {
        name: normalizeNameText(name),
        categoryId: category,
        colours: { create: colors.map((colourId) => ({ colourId })) },
      },
      select: { id: true },
    });
    return { status: "created" as const, articleModelId: model.id };
  });
}

export async function editModel(
  client: PrismaClient,
  {
    articleModelId,
    name,
    category,
    colors,
  }: {
    articleModelId: string;
    name: string;
    category: string;
    colors: string[];
  },
) {
  return client.$transaction(async (tx) => {
    const model = await lockModel(tx, articleModelId);
    if (!model) {
      return { status: "not-found" as const };
    }
    if (await categoryUnavailable(tx, category, articleModelId)) {
      return { status: "category-unavailable" as const };
    }
    if ((await unavailableColourIds(tx, colors, articleModelId)).length > 0) {
      return { status: "color-unavailable" as const };
    }
    // A colour a variant counts stock in stays one of the article's
    // (docs/DECISIONS.md, 079), archived variants included: they keep their
    // history.
    const inUse = await tx.variant.findFirst({
      where: { articleModelId, colourId: { not: null, notIn: colors } },
      select: { id: true },
    });
    if (inUse) {
      return { status: "colour-in-use" as const };
    }
    await tx.articleModel.update({
      where: { id: articleModelId },
      data: {
        name: normalizeNameText(name),
        categoryId: category,
        colours: {
          deleteMany: {},
          create: colors.map((colourId) => ({ colourId })),
        },
      },
      // Never the whole row: it would read back the legacy category column
      // (docs/DECISIONS.md, 083).
      select: { id: true },
    });
    return { status: "updated" as const };
  });
}

// Archiving a model leaves its variants as they are (docs/DECISIONS.md, 028).
export async function setModelArchived(
  client: Client,
  { articleModelId, archived }: { articleModelId: string; archived: boolean },
) {
  const { count } = await client.articleModel.updateMany({
    where: {
      id: articleModelId,
      archivedAt: archived ? null : { not: null },
    },
    data: { archivedAt: archived ? new Date() : null },
  });
  if (count === 1) {
    return { status: archived ? ("archived" as const) : ("restored" as const) };
  }
  const model = await client.articleModel.findUnique({
    where: { id: articleModelId },
    select: { archivedAt: true },
  });
  if (!model) {
    return { status: "not-found" as const };
  }
  return {
    status: archived
      ? ("already-archived" as const)
      : ("already-active" as const),
  };
}

// --- Variants ----------------------------------------------------------------

type SizeHolder = {
  id: string;
  sizeValue: string;
  sizeType: SizeType;
  colour: { name: string } | null;
  archivedAt: Date | null;
};

// The unique index is on the exact stored value: no case folding is needed. A
// size is taken per colour: a colourless variant only meets a colourless one.
async function variantWithSizeValue(
  client: Client,
  articleModelId: string,
  sizeValue: string,
  colourId: string | null,
  exceptId?: string,
): Promise<SizeHolder | null> {
  const row = await client.variant.findFirst({
    where: {
      articleModelId,
      sizeValue,
      colourId,
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: {
      id: true,
      ...variantLabelSelect,
      archivedAt: true,
    },
  });
  return row ?? null;
}

function sizeTaken(holder: SizeHolder) {
  return {
    status: "size-taken" as const,
    archived: holder.archivedAt !== null,
    variantId: holder.id,
    label: toVariantLabelFromRow(holder),
  };
}

// The size is taken but its holder cannot be read again (it was deleted since):
// the label is still derived, with the colour's name, as on every other path.
async function sizeTakenUnread(
  client: Client,
  {
    sizeType,
    sizeValue,
    colourId,
  }: { sizeType: SizeType; sizeValue: string; colourId: string | null },
) {
  const colour = colourId
    ? await client.colour.findUnique({
        where: { id: colourId },
        select: { name: true },
      })
    : null;
  return {
    status: "size-taken" as const,
    archived: false,
    variantId: null,
    label: variantLabel({ sizeType, sizeValue, colourName: colour?.name }),
  };
}

function hasCode(error: unknown, code: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

// The model row is locked for the whole write, so two variants of one model
// cannot both take a size: the second waits, then sees the first. Archiving a
// model waits too, and an archive that came first is seen.
export async function lockModel(
  client: Client,
  articleModelId: string,
): Promise<{ archivedAt: Date | null; stockByColour: boolean } | null> {
  const [model] = await client.$queryRaw<
    { archivedAt: Date | null; stockByColour: boolean }[]
  >`
    SELECT "archivedAt", "stockByColour" FROM "ArticleModel"
    WHERE "id" = ${articleModelId}
    FOR UPDATE`;
  return model ?? null;
}

// What a variant's colour is checked against (docs/DECISIONS.md, 079): read
// after lockModel, so the colours cannot change before the write.
export async function modelColourIds(client: Client, articleModelId: string) {
  const rows = await client.articleModelColour.findMany({
    where: { articleModelId },
    select: { colourId: true },
  });
  return rows.map(({ colourId }) => colourId);
}

export async function addVariant(
  client: PrismaClient,
  {
    articleModelId,
    sizeValue,
    sizeType,
    sortOrder,
    totalQty,
    colourId = null,
  }: {
    articleModelId: string;
    sizeValue: string;
    sizeType: SizeType;
    sortOrder: number;
    totalQty: number;
    // Required when the article counts stock by colour, refused otherwise.
    colourId?: string | null;
  },
) {
  try {
    return await client.$transaction(async (tx) => {
      const model = await lockModel(tx, articleModelId);
      if (!model) {
        return { status: "model-not-found" as const };
      }
      if (model.archivedAt !== null) {
        return { status: "model-archived" as const };
      }
      const problem = variantColourProblem({
        stockByColour: model.stockByColour,
        colourId,
        articleColourIds: await modelColourIds(tx, articleModelId),
        archived: false,
      });
      if (problem) {
        return { status: problem };
      }
      // A deactivated colour stays on the variants that have it and is never
      // newly chosen (docs/DECISIONS.md, 036).
      if (
        colourId !== null &&
        (await unavailableColourIds(tx, [colourId])).length > 0
      ) {
        return { status: "color-unavailable" as const };
      }
      const holder = await variantWithSizeValue(
        tx,
        articleModelId,
        sizeValue,
        colourId,
      );
      if (holder) {
        return sizeTaken(holder);
      }
      const variant = await tx.variant.create({
        data: {
          articleModelId,
          colourId,
          sizeValue,
          sizeType,
          sortOrder,
          totalQty,
          availableQty: totalQty,
        },
        select: { id: true },
      });
      return { status: "created" as const, variantId: variant.id };
    });
  } catch (error) {
    // Two admins added the same size at once: the index decided.
    if (hasCode(error, "P2002")) {
      const raced = await variantWithSizeValue(
        client,
        articleModelId,
        sizeValue,
        colourId,
      );
      return raced
        ? sizeTaken(raced)
        : sizeTakenUnread(client, { sizeType, sizeValue, colourId });
    }
    if (hasCode(error, "P2003")) {
      return { status: "model-not-found" as const };
    }
    throw error;
  }
}

// One transaction: the size and order change with the stock, or neither does.
export async function updateVariant(
  client: PrismaClient,
  {
    variantId,
    sizeValue,
    sizeType,
    sortOrder,
    totalQty,
    previousTotal,
  }: {
    variantId: string;
    sizeValue: string;
    sizeType: SizeType;
    sortOrder: number;
    totalQty: number;
    previousTotal: number;
  },
) {
  // The difference the admin asked for, not the total: a reservation or a
  // return that landed since the form was opened keeps its effect.
  const difference = totalQty - previousTotal;
  const variant = await client.variant.findUnique({
    where: { id: variantId },
    select: { articleModelId: true, colourId: true },
  });
  if (!variant) {
    return { status: "not-found" as const };
  }
  // A size change keeps the variant's colour.
  const { articleModelId, colourId } = variant;

  try {
    return await client.$transaction(async (tx) => {
      const model = await lockModel(tx, articleModelId);
      if (!model) {
        return { status: "not-found" as const };
      }
      const holder = await variantWithSizeValue(
        tx,
        articleModelId,
        sizeValue,
        colourId,
        variantId,
      );
      if (holder) {
        return sizeTaken(holder);
      }

      // Stock rules 2 and 9: one relative update, with its condition in the
      // WHERE clause. Nothing is read and written back.
      const changed = await tx.$executeRaw`
        UPDATE "ArticleVariant"
        SET "totalQty" = "totalQty" + ${difference},
            "availableQty" = "availableQty" + ${difference},
            "updatedAt" = now()
        WHERE "id" = ${variantId}
          AND "availableQty" + ${difference} >= 0`;
      if (changed === 0) {
        const current = await tx.variant.findUnique({
          where: { id: variantId },
          select: { totalQty: true, availableQty: true },
        });
        if (!current) {
          return { status: "not-found" as const };
        }
        return {
          status: "not-enough-available" as const,
          outQty: current.totalQty - current.availableQty,
        };
      }

      await tx.variant.update({
        where: { id: variantId },
        data: { sizeValue, sizeType, sortOrder },
      });
      return { status: "updated" as const };
    });
  } catch (error) {
    // The unique index refused the new size after another admin took it. The
    // transaction is rolled back: the stock change went with it.
    if (hasCode(error, "P2002")) {
      const holder = await variantWithSizeValue(
        client,
        articleModelId,
        sizeValue,
        colourId,
        variantId,
      );
      return holder
        ? sizeTaken(holder)
        : sizeTakenUnread(client, {
            sizeType,
            sizeValue,
            colourId,
          });
    }
    throw error;
  }
}

export async function setVariantArchived(
  client: PrismaClient,
  { variantId, archived }: { variantId: string; archived: boolean },
) {
  if (archived) {
    return changeVariantArchived(client, { variantId, archived });
  }
  // Restoring makes the variant active again, so it must have the colour its
  // article now asks for: an archived variant may have none (docs/DECISIONS.md,
  // 079). The model is locked, so its settings cannot change meanwhile.
  return client.$transaction(async (tx) => {
    const variant = await tx.variant.findUnique({
      where: { id: variantId },
      select: { articleModelId: true, colourId: true, archivedAt: true },
    });
    if (variant && variant.archivedAt !== null) {
      const model = await lockModel(tx, variant.articleModelId);
      const problem =
        model &&
        variantColourProblem({
          stockByColour: model.stockByColour,
          colourId: variant.colourId,
          articleColourIds: await modelColourIds(tx, variant.articleModelId),
          archived: false,
        });
      if (problem) {
        return { status: problem };
      }
    }
    return changeVariantArchived(tx, { variantId, archived });
  });
}

async function changeVariantArchived(
  client: Client,
  { variantId, archived }: { variantId: string; archived: boolean },
) {
  const { count } = await client.variant.updateMany({
    where: {
      id: variantId,
      archivedAt: archived ? null : { not: null },
    },
    data: { archivedAt: archived ? new Date() : null },
  });
  if (count === 1) {
    return { status: archived ? ("archived" as const) : ("restored" as const) };
  }
  const variant = await client.variant.findUnique({
    where: { id: variantId },
    select: { archivedAt: true },
  });
  if (!variant) {
    return { status: "not-found" as const };
  }
  return {
    status: archived
      ? ("already-archived" as const)
      : ("already-active" as const),
  };
}
