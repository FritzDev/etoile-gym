// The category rules on a real PostgreSQL: the admin's operations, and what
// only the database can refuse (docs/DECISIONS.md, 067). `prisma migrate diff`
// does not see the check constraints or the expression index, so these tests
// are what notices them missing.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { findModel } from "@/lib/catalogue/catalogue";
import {
  startingCategories,
  startingCategoryIds,
} from "@/lib/catalogue/categories";
import {
  createCategory,
  listActiveCategories,
  moveCategory,
  parseCategoryFilters,
  readCategoryPages,
  setCategoryDeactivated,
  updateCategory,
} from "@/lib/catalogue/category-list";
import { db } from "@/lib/core/db";
import { decodePageCursor } from "@/lib/core/pagination";
import { createArticleModel } from "../../../tests/support/article-records";
import { refusalOf } from "../../../tests/support/database-refusal";
import { emptyDatabase } from "../../../tests/support/empty-database";
import { readWholeList } from "../../../tests/support/whole-list";

beforeEach(() => emptyDatabase(db));

const allCategories = (filters: ReturnType<typeof parseCategoryFilters>) =>
  readWholeList((pageSize) =>
    readCategoryPages(db, filters, 1, null, pageSize),
  );

const insertCategory = (name: string, { symbol = "🎀", sortOrder = 50 } = {}) =>
  refusalOf(
    () => db.$executeRaw`
      INSERT INTO "ArticleCategory" ("id", "name", "symbol", "sortOrder", "updatedAt")
      VALUES (${randomUUID()}, ${name}, ${symbol}, ${sortOrder}, now())`,
  );

describe("the database's category rules", () => {
  test.each([
    ["empty", ""],
    ["only spaces", "   "],
    ["a no-break space", " "],
    ["invisible characters", "\u200B"],
    ["two spaces", "Bas  tenus"],
    ["a trailing space", "Bas "],
    ["a decomposed accent", "Base\u0301"],
    ["more than 50 characters", "a".repeat(51)],
  ])("refuses a name that is %s", async (_case, name) => {
    expect(await insertCategory(name)).toBe("23514 ArticleCategory_name_check");
  });

  test.each([
    ["empty", ""],
    ["only spaces", "  "],
    ["more than 32 characters", "👖".repeat(33)],
    ["a decomposed emoji", "e\u0301"],
  ])("refuses a symbol that is %s", async (_case, symbol) => {
    expect(await insertCategory(`Catégorie ${randomUUID()}`, { symbol })).toBe(
      "23514 ArticleCategory_symbol_check",
    );
  });

  test("refuses a name already used, ignoring case and accents", async () => {
    const suffix = randomUUID();
    expect(await insertCategory(`Bas ${suffix}`)).toBe("accepted");

    for (const taken of [`BAS ${suffix}`, `Bás ${suffix}`]) {
      expect(await insertCategory(taken)).toBe(
        "23505 ArticleCategory_name_key",
      );
    }
  });

  test("holds the four starting categories with their names, symbols and order", async () => {
    expect(
      await db.articleCategory.findMany({
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, symbol: true, sortOrder: true },
      }),
    ).toEqual(
      startingCategories.map(({ id, name, symbol, sortOrder }) => ({
        id,
        name,
        symbol,
        sortOrder,
      })),
    );
  });

  test("an article model's category is required and must exist", async () => {
    expect(
      await refusalOf(
        () =>
          db.$executeRaw`
          INSERT INTO "ArticleModel" ("id", "name", "categoryId", "updatedAt")
          VALUES (${randomUUID()}, 'Tutus', NULL, now())`,
      ),
    ).toBe("23502 categoryId");
    expect(
      await refusalOf(
        () =>
          db.$executeRaw`
          INSERT INTO "ArticleModel" ("id", "name", "categoryId", "updatedAt")
          VALUES (${randomUUID()}, 'Tutus', ${randomUUID()}, now())`,
      ),
    ).toBe("23503 ArticleModel_categoryId_fkey");
  });

  test("a category that an article model has cannot be deleted", async () => {
    await createArticleModel(db);

    expect(
      await refusalOf(() =>
        db.articleCategory.delete({
          where: { id: startingCategoryIds.BOTTOM },
        }),
      ),
    ).toBe("23001 ArticleModel_categoryId_fkey");
  });
});

// Another admin's transaction holds the name, uncommitted: a read cannot see
// it, so only the unique index can decide. This is the race the advisory lock
// and the P2002 fallback are there for.
async function holdName(name: string) {
  let inserted = () => {};
  const hasInserted = new Promise<void>((resolve) => {
    inserted = resolve;
  });
  const holding = db.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO "ArticleCategory" ("id", "name", "symbol", "sortOrder", "updatedAt")
      VALUES (${randomUUID()}, ${name}, '🎀', 50, now())`;
    inserted();
    await new Promise((resolve) => setTimeout(resolve, 300));
  });
  await hasInserted;
  return holding;
}

describe("what an admin does with categories", () => {
  test("creates a category, which goes last", async () => {
    const name = `Catégorie ${randomUUID()}`;
    const result = await createCategory(db, {
      name,
      symbol: "🧢",
    });

    expect(result).toMatchObject({ status: "created" });
    const row = await db.articleCategory.findFirstOrThrow({
      where: { name },
    });
    expect(row).toMatchObject({
      symbol: "🧢",
      sortOrder: startingCategories.length,
      deactivatedAt: null,
    });
    expect(
      (await readCategoryPages(db, parseCategoryFilters({}))).items.at(-1),
    ).toMatchObject({ id: row.id, name, modelCount: 0 });
  });

  test("refuses a name another category already has, whatever its state", async () => {
    const name = `Bas ${randomUUID()}`;
    await createCategory(db, {
      name,
      symbol: "👖",
    });

    for (const taken of [
      name,
      name.toLocaleUpperCase("fr"),
      name.replace("a", "á"),
    ]) {
      expect(
        await createCategory(db, {
          name: taken,
          symbol: "🎀",
        }),
      ).toMatchObject({ status: "name-taken" });
    }
    expect(await db.articleCategory.count()).toBe(
      startingCategories.length + 1,
    );
  });

  test("refuses a name another admin is still holding", async () => {
    const name = `Course ${randomUUID()}`;
    const holding = holdName(name);

    try {
      expect(await createCategory(db, { name, symbol: "🎀" })).toMatchObject({
        status: "name-taken",
        deactivated: false,
      });
    } finally {
      await holding;
    }
    expect(await db.articleCategory.count()).toBe(
      startingCategories.length + 1,
    );
  });

  test("two categories created at the same moment take different orders", async () => {
    const names = [`Course A ${randomUUID()}`, `Course B ${randomUUID()}`];

    const results = await Promise.all(
      names.map((name) => createCategory(db, { name, symbol: "🧢" })),
    );

    expect(results).toMatchObject([
      { status: "created" },
      { status: "created" },
    ]);
    // Both go last, each with its own order: two admins creating at the same
    // moment must not build two rows a move would swap with itself.
    const rows = await db.articleCategory.findMany({
      where: { name: { in: names } },
      orderBy: { sortOrder: "asc" },
      select: { sortOrder: true },
    });
    expect(rows).toEqual([
      { sortOrder: startingCategories.length },
      { sortOrder: startingCategories.length + 1 },
    ]);
  });

  test("renames and changes the symbol, which shows where the model is", async () => {
    const model = await createArticleModel(db, { category: "BOTTOM" });
    const renamed = `Bas tenus ${randomUUID()}`;

    expect((await findModel(db, model.id))?.category).toMatchObject({
      name: "Bas",
      symbol: "👖",
    });
    expect(
      await updateCategory(db, {
        categoryId: startingCategoryIds.BOTTOM,
        name: renamed,
        symbol: "🩳",
      }),
    ).toEqual({ status: "updated" });
    expect((await findModel(db, model.id))?.category).toMatchObject({
      name: renamed,
      symbol: "🩳",
    });
  });

  test("an update of an unknown category is refused", async () => {
    expect(
      await updateCategory(db, {
        categoryId: randomUUID(),
        name: "Inconnue",
        symbol: "🎀",
      }),
    ).toEqual({ status: "not-found" });
  });

  test("deactivates and reactivates a category, and offers only active ones", async () => {
    const created = await createCategory(db, {
      name: `Catégorie ${randomUUID()}`,
      symbol: "🧢",
    });
    if (created.status !== "created") {
      throw new Error(created.status);
    }
    const before = await listActiveCategories(db);

    expect(
      await setCategoryDeactivated(db, {
        categoryId: created.categoryId,
        deactivated: true,
      }),
    ).toEqual({ status: "deactivated" });
    expect(
      await setCategoryDeactivated(db, {
        categoryId: created.categoryId,
        deactivated: true,
      }),
    ).toEqual({ status: "already-deactivated" });
    expect(
      (await listActiveCategories(db)).some(
        ({ id }) => id === created.categoryId,
      ),
    ).toBe(false);
    expect(await listActiveCategories(db)).toHaveLength(before.length - 1);
    expect(
      await allCategories(parseCategoryFilters({ state: "deactivated" })),
    ).toContainEqual(
      expect.objectContaining({ id: created.categoryId, deactivated: true }),
    );

    expect(
      await setCategoryDeactivated(db, {
        categoryId: created.categoryId,
        deactivated: false,
      }),
    ).toEqual({ status: "reactivated" });
    expect(
      await setCategoryDeactivated(db, {
        categoryId: created.categoryId,
        deactivated: false,
      }),
    ).toEqual({ status: "not-deactivated" });
    expect(
      (await listActiveCategories(db)).some(
        ({ id }) => id === created.categoryId,
      ),
    ).toBe(true);
    expect(
      await setCategoryDeactivated(db, {
        categoryId: randomUUID(),
        deactivated: true,
      }),
    ).toEqual({ status: "not-found" });
  });

  test("counts the article models of each category", async () => {
    await createArticleModel(db, { category: "TOP" });
    await createArticleModel(db, { category: "TOP", name: "Autre haut" });
    const archived = await createArticleModel(db, {
      category: "TOP",
      name: "Haut archivé",
    });
    await db.articleModel.update({
      where: { id: archived.id },
      data: { archivedAt: new Date() },
    });

    const rows = await allCategories(parseCategoryFilters({ state: "all" }));
    expect(rows.find(({ id }) => id === startingCategoryIds.TOP)).toMatchObject(
      { modelCount: 3 },
    );
    expect(
      rows.find(({ id }) => id === startingCategoryIds.BOTTOM),
    ).toMatchObject({ modelCount: 0 });
  });
});

describe("reordering", () => {
  test("moves a category up and down by swapping with its neighbour", async () => {
    const bottom = startingCategoryIds.BOTTOM;
    const top = startingCategoryIds.TOP;

    expect(
      await moveCategory(db, {
        categoryId: top,
        direction: "up",
        state: "all",
      }),
    ).toEqual({ status: "moved" });
    expect(
      (await allCategories(parseCategoryFilters({ state: "all" }))).map(
        ({ id }) => id,
      ),
    ).toEqual([
      top,
      bottom,
      startingCategoryIds.DRESS_JUMPSUIT,
      startingCategoryIds.ACCESSORIES,
    ]);
    expect(
      await moveCategory(db, {
        categoryId: top,
        direction: "down",
        state: "all",
      }),
    ).toEqual({ status: "moved" });
    expect(
      (await allCategories(parseCategoryFilters({ state: "all" }))).map(
        ({ id }) => id,
      ),
    ).toEqual(startingCategories.map(({ id }) => id));
  });

  test("refuses to move past either end, and an unknown category", async () => {
    expect(
      await moveCategory(db, {
        categoryId: startingCategoryIds.BOTTOM,
        direction: "up",
        state: "active",
      }),
    ).toEqual({ status: "first-category" });
    expect(
      await moveCategory(db, {
        categoryId: startingCategoryIds.ACCESSORIES,
        direction: "down",
        state: "active",
      }),
    ).toEqual({ status: "last-category" });
    expect(
      await moveCategory(db, {
        categoryId: randomUUID(),
        direction: "up",
        state: "active",
      }),
    ).toEqual({ status: "not-found" });
    // Nothing moved.
    expect(
      (await allCategories(parseCategoryFilters({ state: "all" }))).map(
        ({ id }) => id,
      ),
    ).toEqual(startingCategories.map(({ id }) => id));
  });

  test("an active row swaps with its visible neighbour, skipping a deactivated one", async () => {
    // A deactivated row sits between two active ones: the default list hides
    // it, so it is not the visible neighbour of either.
    await setCategoryDeactivated(db, {
      categoryId: startingCategoryIds.TOP,
      deactivated: true,
    });

    expect(
      await moveCategory(db, {
        categoryId: startingCategoryIds.DRESS_JUMPSUIT,
        direction: "up",
        state: "active",
      }),
    ).toEqual({ status: "moved" });
    expect(
      (await allCategories(parseCategoryFilters({}))).map(({ id }) => id),
    ).toEqual([
      startingCategoryIds.DRESS_JUMPSUIT,
      startingCategoryIds.BOTTOM,
      startingCategoryIds.ACCESSORIES,
    ]);
    // The deactivated row kept its place between them.
    expect(
      (await allCategories(parseCategoryFilters({ state: "all" }))).map(
        ({ id }) => id,
      ),
    ).toEqual([
      startingCategoryIds.DRESS_JUMPSUIT,
      startingCategoryIds.TOP,
      startingCategoryIds.BOTTOM,
      startingCategoryIds.ACCESSORIES,
    ]);
    // The first visible row cannot move past a hidden deactivated one. Put
    // the deactivated row above it, moving the deactivated row among all.
    expect(
      await moveCategory(db, {
        categoryId: startingCategoryIds.TOP,
        direction: "up",
        state: "all",
      }),
    ).toEqual({ status: "moved" });
    expect(
      await moveCategory(db, {
        categoryId: startingCategoryIds.DRESS_JUMPSUIT,
        direction: "up",
        state: "active",
      }),
    ).toEqual({ status: "first-category" });
  });

  test("reorders a deactivated category too: it comes back where it left", async () => {
    const middle = startingCategoryIds.DRESS_JUMPSUIT;
    await setCategoryDeactivated(db, { categoryId: middle, deactivated: true });

    expect(
      await moveCategory(db, {
        categoryId: middle,
        direction: "up",
        state: "all",
      }),
    ).toEqual({ status: "moved" });
    expect(
      (await allCategories(parseCategoryFilters({ state: "deactivated" }))).map(
        ({ id }) => id,
      ),
    ).toEqual([middle]);
    // Among the deactivated rows alone it is the first: no neighbour to swap
    // with, even though active rows sit above it.
    expect(
      await moveCategory(db, {
        categoryId: middle,
        direction: "up",
        state: "deactivated",
      }),
    ).toEqual({ status: "first-category" });
    // The list's order itself is the sort order: the row moved above Hauts.
    expect(
      (
        await db.articleCategory.findUniqueOrThrow({
          where: { id: middle },
        })
      ).sortOrder,
    ).toBeLessThan(
      (
        await db.articleCategory.findUniqueOrThrow({
          where: { id: startingCategoryIds.TOP },
        })
      ).sortOrder,
    );
  });
});

describe("the categories list pages", () => {
  test("reads two categories at a time in order without a duplicate", async () => {
    const first = await readCategoryPages(
      db,
      parseCategoryFilters({ state: "all" }),
      1,
      null,
      2,
    );
    expect(first.items.map(({ name }) => name)).toEqual(["Bas", "Hauts"]);
    const cursor = decodePageCursor(first.nextCursor, 2);
    expect(cursor).not.toBeNull();

    const second = await readCategoryPages(
      db,
      parseCategoryFilters({ state: "all" }),
      1,
      cursor,
      2,
    );
    expect(second.items.map(({ name }) => name)).toEqual([
      "Robes & combis",
      "Accessoires",
    ]);
    expect(second.nextCursor).toBeNull();
  });

  test("shows the active categories by default, and the others on request", async () => {
    await setCategoryDeactivated(db, {
      categoryId: startingCategoryIds.ACCESSORIES,
      deactivated: true,
    });

    expect(
      (await readCategoryPages(db, parseCategoryFilters({}))).items.map(
        ({ name }) => name,
      ),
    ).toEqual(["Bas", "Hauts", "Robes & combis"]);
    expect(
      (
        await readCategoryPages(
          db,
          parseCategoryFilters({ state: "deactivated" }),
        )
      ).items.map(({ name }) => name),
    ).toEqual(["Accessoires"]);
    expect(
      (await readCategoryPages(db, parseCategoryFilters({ state: "all" })))
        .items,
    ).toHaveLength(4);
  });
});
