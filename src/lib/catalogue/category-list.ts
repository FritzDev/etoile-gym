// The categories (« Catégories ») admins keep: create, rename, change the
// symbol, reorder, deactivate and reactivate. A category is never deleted,
// because the article models that have it keep it (docs/DECISIONS.md, 067).
// Server only. The Server Actions check the session and the role and validate
// the input before calling these.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { CategoryRef } from "@/lib/catalogue/categories";
import { compareCategories } from "@/lib/catalogue/categories";
import {
  defaultPageSize,
  firstListValue,
  type PageBatch,
  type PageCursor,
  readLimit,
  takePageBatch,
} from "@/lib/core/pagination";

type Client = PrismaClient | Prisma.TransactionClient;

// The columns of a category every screen reads. Query them with this select, so
// no screen builds a label from half of its inputs.
export const categoryFields = {
  id: true,
  name: true,
  symbol: true,
  sortOrder: true,
  deactivatedAt: true,
} satisfies Prisma.ArticleCategorySelect;

export type StoredCategory = Prisma.ArticleCategoryGetPayload<{
  select: typeof categoryFields;
}>;

export function toCategoryRef(row: StoredCategory): CategoryRef {
  const { deactivatedAt, ...category } = row;
  return { ...category, active: deactivatedAt === null };
}

export type CategorySummary = {
  id: string;
  name: string;
  symbol: string;
  sortOrder: number;
  deactivated: boolean;
  // How many article models, archived or not, carry the category.
  modelCount: number;
};

// The order a new category starts at, read from the whole list: the page on
// screen may not hold the highest one. Read under the order lock, inside the
// creation's transaction, or two admins creating at once read the same highest
// and build two rows that share an order a move then swaps with itself.
async function nextCategorySortOrder(client: Client) {
  const highest = await client.articleCategory.aggregate({
    _max: { sortOrder: true },
  });
  return (highest._max.sortOrder ?? -1) + 1;
}

// --- Reading a page -----------------------------------------------------------

export type CategoryStateFilter = "all" | "active" | "deactivated";

export type CategoryFilters = {
  state: CategoryStateFilter;
};

export type CategoryFiltersInput = {
  [key: string]: string | string[] | undefined;
};

// The categories are few and have no search (docs/DECISIONS.md, 067): only the
// state filter is kept in the address.
export function parseCategoryFilters(
  input: CategoryFiltersInput,
): CategoryFilters {
  const state = firstListValue(input.state);
  return {
    // Active rows only unless the address asks otherwise
    // (docs/DECISIONS.md, 050): an admin list never loads the deactivated rows
    // by default.
    state:
      state === "all" || state === "deactivated" ? state : ("active" as const),
  };
}

export function hasActiveCategoryFilters(filters: CategoryFilters) {
  return filters.state !== "active";
}

type CategoryIdRow = { id: string; sortOrder: number; nameKey: string };

async function readCategoryIdRows(
  client: Client,
  filters: CategoryFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions: Prisma.Sql[] = [];
  if (filters.state === "active") {
    conditions.push(Prisma.sql`c."deactivatedAt" IS NULL`);
  } else if (filters.state === "deactivated") {
    conditions.push(Prisma.sql`c."deactivatedAt" IS NOT NULL`);
  }
  if (cursor !== null) {
    const order = Number(cursor.key[0] ?? 0);
    const nameKey = String(cursor.key[1] ?? "");
    conditions.push(Prisma.sql`(
      c."sortOrder" > ${order}
      OR (
        c."sortOrder" = ${order}
        AND (
          "category_name_key"(c."name") > ${nameKey}
          OR (
            "category_name_key"(c."name") = ${nameKey}
            AND c."id" > ${cursor.id}
          )
        )
      )
    )`);
  }
  const where =
    conditions.length === 0
      ? Prisma.empty
      : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
  return client.$queryRaw<CategoryIdRow[]>(Prisma.sql`
    SELECT c."id", c."sortOrder",
      "category_name_key"(c."name") AS "nameKey"
    FROM "CostumeCategory" c
    ${where}
    ORDER BY c."sortOrder", "category_name_key"(c."name"), c."id"
    LIMIT ${take}
  `);
}

// The categories list, one page at a time, with the pages the address claims.
export async function readCategoryPages(
  client: Client,
  filters: CategoryFilters,
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageBatch<CategorySummary>> {
  const take = pageSize * pageCount;
  const ids = await readCategoryIdRows(
    client,
    filters,
    cursor,
    readLimit(take),
  );
  const rows = await client.articleCategory.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: {
      id: true,
      name: true,
      symbol: true,
      sortOrder: true,
      deactivatedAt: true,
      _count: { select: { models: true } },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [
    row.sortOrder,
    row.nameKey,
  ]);
  return {
    items: page.items.flatMap(({ id }) => {
      const row = byId.get(id);
      return row
        ? [
            {
              id: row.id,
              name: row.name,
              symbol: row.symbol,
              sortOrder: row.sortOrder,
              deactivated: row.deactivatedAt !== null,
              modelCount: row._count.models,
            },
          ]
        : [];
    }),
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

// What the article model forms and the catalogue filters offer: the active
// categories only, in the list's order. A deactivated category is still shown
// where it is history, never as a choice.
export async function listActiveCategories(
  client: Client,
): Promise<CategoryRef[]> {
  const categories = await client.articleCategory.findMany({
    where: { deactivatedAt: null },
    select: { id: true, name: true, symbol: true, sortOrder: true },
  });
  return categories
    .sort(compareCategories)
    .map((category) => ({ ...category, active: true }));
}

// The name as the database compares it: ignoring case and accents.
async function findByName(client: Client, name: string) {
  const [category] = await client.$queryRaw<
    { id: string; deactivatedAt: Date | null }[]
  >`
    SELECT "id", "deactivatedAt" FROM "CostumeCategory"
    WHERE "category_name_key"("name") = "category_name_key"(${name})
    LIMIT 1`;
  return category ?? null;
}

// Two admins naming a category at the same moment must not both pass the read
// below: the lock is taken on the name as the database compares it, so the
// second waits and then sees the first one's category. $executeRaw, because the
// lock returns no column.
async function lockName(tx: Prisma.TransactionClient, name: string) {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(
      hashtext('etoile-gym:category-name'),
      hashtext("category_name_key"(${name})))`;
}

// Every operation that reads or writes the orders takes this lock, so two
// admins acting at the same moment still get the list's own rules: a creation
// cannot read the highest order while a move swaps it. $executeRaw, because the
// lock returns no column.
async function lockOrder(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtext('etoile-gym:category-order'))`;
}

function hasCode(error: unknown, code: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

async function nameTakenByRace(client: Client, name: string, error: unknown) {
  const raced = await findByName(client, name);
  if (!raced) {
    throw error;
  }
  return {
    status: "name-taken" as const,
    deactivated: raced.deactivatedAt !== null,
    categoryId: raced.id,
  };
}

export type CreateCategoryResult =
  | { status: "created"; categoryId: string }
  | { status: "name-taken"; deactivated: boolean; categoryId: string };

// A new category goes last (docs/DECISIONS.md, 067). The order is read inside
// the transaction, under the same lock the moves take, so two admins creating
// different categories at the same moment get different orders.
export async function createCategory(
  client: PrismaClient,
  { name, symbol }: { name: string; symbol: string },
): Promise<CreateCategoryResult> {
  try {
    return await client.$transaction(async (tx) => {
      await lockName(tx, name);
      await lockOrder(tx);
      const existing = await findByName(tx, name);
      if (existing) {
        return {
          status: "name-taken" as const,
          deactivated: existing.deactivatedAt !== null,
          categoryId: existing.id,
        };
      }
      const category = await tx.articleCategory.create({
        data: { name, symbol, sortOrder: await nextCategorySortOrder(tx) },
        select: { id: true },
      });
      return { status: "created" as const, categoryId: category.id };
    });
  } catch (error) {
    if (!hasCode(error, "P2002")) {
      throw error;
    }
    return nameTakenByRace(client, name, error);
  }
}

export type UpdateCategoryResult =
  | { status: "updated" }
  | { status: "not-found" }
  | { status: "name-taken"; deactivated: boolean; categoryId: string };

// One form carries the name and the symbol: renaming a category shows
// everywhere at once because every screen derives its label from this row.
export async function updateCategory(
  client: PrismaClient,
  {
    categoryId,
    name,
    symbol,
  }: { categoryId: string; name: string; symbol: string },
): Promise<UpdateCategoryResult> {
  try {
    return await client.$transaction(async (tx) => {
      const category = await tx.articleCategory.findUnique({
        where: { id: categoryId },
        select: { id: true },
      });
      if (!category) {
        return { status: "not-found" as const };
      }
      await lockName(tx, name);
      const existing = await findByName(tx, name);
      if (existing && existing.id !== categoryId) {
        return {
          status: "name-taken" as const,
          deactivated: existing.deactivatedAt !== null,
          categoryId: existing.id,
        };
      }
      const changed = await tx.articleCategory.updateMany({
        where: { id: categoryId },
        data: { name, symbol },
      });
      return changed.count === 1
        ? { status: "updated" as const }
        : { status: "not-found" as const };
    });
  } catch (error) {
    if (!hasCode(error, "P2002")) {
      throw error;
    }
    return nameTakenByRace(client, name, error);
  }
}

export type CategoryStateResult =
  | { status: "deactivated" | "reactivated" }
  | { status: "not-found" | "already-deactivated" | "not-deactivated" };

// The conditional update names the expected state, so two admins acting at the
// same moment get one change and one refusal, the way colours do.
export async function setCategoryDeactivated(
  client: Client,
  { categoryId, deactivated }: { categoryId: string; deactivated: boolean },
): Promise<CategoryStateResult> {
  const changed = await client.articleCategory.updateMany({
    where: deactivated
      ? { id: categoryId, deactivatedAt: null }
      : { id: categoryId, deactivatedAt: { not: null } },
    data: { deactivatedAt: deactivated ? new Date() : null },
  });
  if (changed.count === 1) {
    return { status: deactivated ? "deactivated" : "reactivated" };
  }
  const category = await client.articleCategory.findUnique({
    where: { id: categoryId },
    select: { deactivatedAt: true },
  });
  if (!category) {
    return { status: "not-found" };
  }
  return {
    status: deactivated ? "already-deactivated" : "not-deactivated",
  };
}

export type CategoryMoveResult =
  | { status: "moved" }
  | { status: "not-found" | "first-category" | "last-category" };

// Reordering swaps the category's sort order with its neighbour's, in the
// order the screens show (sort order, name key, id). Two admins moving rows at
// the same moment wait for one another: the lock serializes every move, so a
// swap never reads a half-applied one. The neighbour is read among the rows the
// list's state filter shows, not the whole table nor the page on screen: a
// deactivated row between two active ones is not the visible neighbour of
// either, so a move must skip it, and the first visible row cannot move past
// a hidden one. The two orders are always distinct: the migration starts the
// list on distinct ones and a new category takes the highest plus one under
// the same lock, so a swap never has to invent a value.
export async function moveCategory(
  client: PrismaClient,
  {
    categoryId,
    direction,
    state,
  }: {
    categoryId: string;
    direction: "up" | "down";
    state: CategoryStateFilter;
  },
): Promise<CategoryMoveResult> {
  return client.$transaction(async (tx) => {
    await lockOrder(tx);
    const [category] = await tx.$queryRaw<
      { id: string; name: string; sortOrder: number }[]
    >`
      SELECT "id", "name", "sortOrder" FROM "CostumeCategory"
      WHERE "id" = ${categoryId}
      FOR UPDATE`;
    if (!category) {
      return { status: "not-found" as const };
    }
    const stateCondition =
      state === "active"
        ? Prisma.sql`AND "deactivatedAt" IS NULL`
        : state === "deactivated"
          ? Prisma.sql`AND "deactivatedAt" IS NOT NULL`
          : Prisma.empty;
    const before = Prisma.sql`(
      "sortOrder",
      "category_name_key"("name"),
      "id"
    ) < (${category.sortOrder}::int, "category_name_key"(${category.name}), ${category.id})`;
    const after = Prisma.sql`(
      "sortOrder",
      "category_name_key"("name"),
      "id"
    ) > (${category.sortOrder}::int, "category_name_key"(${category.name}), ${category.id})`;
    const [neighbour] = await tx.$queryRaw<{ id: string; sortOrder: number }[]>`
      SELECT "id", "sortOrder" FROM "CostumeCategory"
      WHERE ${direction === "up" ? before : after} ${stateCondition}
      ORDER BY "sortOrder" ${direction === "up" ? Prisma.sql`DESC` : Prisma.sql`ASC`},
        "category_name_key"("name") ${direction === "up" ? Prisma.sql`DESC` : Prisma.sql`ASC`},
        "id" ${direction === "up" ? Prisma.sql`DESC` : Prisma.sql`ASC`}
      LIMIT 1
      FOR UPDATE`;
    if (!neighbour) {
      return {
        status: direction === "up" ? "first-category" : "last-category",
      } as const;
    }
    await tx.articleCategory.update({
      where: { id: category.id },
      data: { sortOrder: neighbour.sortOrder },
    });
    await tx.articleCategory.update({
      where: { id: neighbour.id },
      data: { sortOrder: category.sortOrder },
    });
    return { status: "moved" as const };
  });
}
