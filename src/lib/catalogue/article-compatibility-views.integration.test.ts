// The previous release names the tables « CostumeModel », « CostumeCategory »,
// « CostumeModelColour » and « Variant », and the column « costumeModelId ». It
// keeps serving while a release migrates, so the rename migration leaves a
// view under each old name (docs/DECISIONS.md, 078). These tests run the kinds
// of reads and writes the previous release makes, with its names, and look at
// the new tables: raw SQL, because the kinds of statements are what matters.
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { beforeEach, describe, expect, test } from "vitest";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { startingColourIds } from "@/lib/catalogue/colors";
import { db } from "@/lib/core/db";
import { createArticleModel } from "../../../tests/support/article-records";
import { refusalOf } from "../../../tests/support/database-refusal";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

const red = startingColourIds.RED;
const green = startingColourIds.GREEN;

// What the previous release writes for a model: its legacy category value,
// never « categoryId ».
async function oldModel(name = "Short d'exemple") {
  const id = randomUUID();
  await db.$executeRaw`
    INSERT INTO "CostumeModel" ("id", "name", "category", "updatedAt")
    VALUES (${id}, ${name}, 'TOP', now())`;
  return id;
}

async function oldVariant(
  modelId: string,
  { sizeValue = "S", totalQty = 5, availableQty = 5 } = {},
) {
  const id = randomUUID();
  await db.$executeRaw`
    INSERT INTO "Variant" ("id", "costumeModelId", "sizeValue", "sizeType",
      "sortOrder", "totalQty", "availableQty", "updatedAt")
    VALUES (${id}, ${modelId}, ${sizeValue}, 'LETTER'::"SizeType", 0,
      ${totalQty}, ${availableQty}, now())`;
  return id;
}

describe("what exists after the migration", () => {
  test("the only costume objects are the four views", async () => {
    const objects = await db.$queryRaw<{ kind: string; name: string }[]>`
      SELECT 'relation' AS "kind", c.relname AS "name"
        FROM pg_class c
       WHERE c.relnamespace = current_schema()::regnamespace
         AND c.relname ILIKE '%costume%'
      UNION ALL
      SELECT 'constraint', con.conname
        FROM pg_constraint con
       WHERE con.connamespace = current_schema()::regnamespace
         AND con.conname ILIKE '%costume%'
      UNION ALL
      SELECT 'function', p.proname
        FROM pg_proc p
       WHERE p.pronamespace = current_schema()::regnamespace
         AND p.proname ILIKE '%costume%'
      UNION ALL
      SELECT 'trigger', t.tgname
        FROM pg_trigger t
       WHERE NOT t.tgisinternal AND t.tgname ILIKE '%costume%'
      UNION ALL
      SELECT 'column', c.table_name || '.' || c.column_name
        FROM information_schema.columns c
       WHERE c.table_schema = current_schema()
         AND c.column_name ILIKE '%costume%'
         AND c.table_name NOT IN (
           'CostumeCategory', 'CostumeModel', 'CostumeModelColour', 'Variant'
         )
       ORDER BY 1, 2`;
    expect(objects).toEqual([
      { kind: "relation", name: "CostumeCategory" },
      { kind: "relation", name: "CostumeModel" },
      { kind: "relation", name: "CostumeModelColour" },
    ]);

    // "Variant" has no costume in its name: its view is the only relation, index
    // or constraint left under it, the table being "ArticleVariant".
    const variants = await db.$queryRaw<{ name: string; relkind: string }[]>`
      SELECT relname AS "name", relkind::text AS "relkind" FROM pg_class
       WHERE relnamespace = current_schema()::regnamespace
         AND relname LIKE 'Variant%'
      UNION ALL
      SELECT conname, 'constraint' FROM pg_constraint
       WHERE connamespace = current_schema()::regnamespace
         AND conname LIKE 'Variant%'`;
    expect(variants).toEqual([{ name: "Variant", relkind: "v" }]);

    const kinds = await db.$queryRaw<{ relname: string; relkind: string }[]>`
      SELECT relname, relkind::text FROM pg_class
       WHERE relnamespace = current_schema()::regnamespace
         AND relname IN ('CostumeCategory', 'CostumeModel',
           'CostumeModelColour', 'Variant')
       ORDER BY relname`;
    expect(kinds.map(({ relkind }) => relkind)).toEqual(["v", "v", "v", "v"]);
  });

  test("the hand-written triggers and functions keep their place under the new names", async () => {
    const [{ count }] = await db.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS "count"
        FROM pg_trigger t
        JOIN pg_proc p ON p.oid = t.tgfoid
       WHERE NOT t.tgisinternal
         AND t.tgrelid = '"ArticleModel"'::regclass
         AND t.tgname = 'ArticleModel_legacy_category'
         AND p.proname = 'article_model_category_from_legacy'`;
    expect(count).toBe(1);
  });
});

describe("reads of the previous release", () => {
  test("select every column of each view under its old names", async () => {
    const model = await createArticleModel(db, { colours: ["RED"] });
    const variantId = await oldVariant(model.id);

    const [category] = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "CostumeCategory" WHERE "id" = ${startingCategoryIds.BOTTOM}`;
    const [row] = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "CostumeModel" WHERE "id" = ${model.id}`;
    const [colour] = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "CostumeModelColour" WHERE "costumeModelId" = ${model.id}`;
    const [variant] = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "Variant" WHERE "id" = ${variantId}`;

    expect(Object.keys(category).sort()).toEqual(
      [
        "createdAt",
        "deactivatedAt",
        "id",
        "name",
        "sortOrder",
        "symbol",
        "updatedAt",
      ].sort(),
    );
    expect(Object.keys(row).sort()).toEqual(
      [
        "archivedAt",
        "category",
        "categoryId",
        "createdAt",
        "id",
        "name",
        "photoKey",
        "updatedAt",
      ].sort(),
    );
    expect(colour).toEqual({ costumeModelId: model.id, colourId: red });
    expect(Object.keys(variant).sort()).toEqual(
      [
        "archivedAt",
        "availableQty",
        "costumeModelId",
        "createdAt",
        "id",
        "sizeType",
        "sizeValue",
        "sortOrder",
        "totalQty",
        "updatedAt",
      ].sort(),
    );
    expect(variant.costumeModelId).toBe(model.id);
  });

  test("join the old names, as the previous release's catalogue does", async () => {
    const model = await createArticleModel(db, { name: "Tutu", colours: [] });
    await oldVariant(model.id, { sizeValue: "S" });
    await oldVariant(model.id, { sizeValue: "M", availableQty: 0 });

    const rows = await db.$queryRaw<{ name: string; sizeValue: string }[]>`
      SELECT m."name", v."sizeValue"
        FROM "CostumeModel" m
        JOIN "CostumeCategory" c ON c."id" = m."categoryId"
        JOIN "Variant" v ON v."costumeModelId" = m."id" AND v."availableQty" > 0
       WHERE m."archivedAt" IS NULL`;
    expect(rows).toEqual([{ name: "Tutu", sizeValue: "S" }]);
  });
});

describe("writes of the previous release", () => {
  test("an insert through a view lands in the table, defaults included", async () => {
    const categoryId = randomUUID();
    await db.$executeRaw`
      INSERT INTO "CostumeCategory" ("id", "name", "symbol", "sortOrder", "updatedAt")
      VALUES (${categoryId}, 'Chaussons', '🩰', 9, now())`;
    const modelId = await oldModel("Justaucorps");
    const variantId = await oldVariant(modelId);
    await db.$executeRaw`
      INSERT INTO "CostumeModelColour" ("costumeModelId", "colourId")
      VALUES (${modelId}, ${red})`;

    const [category] = await db.$queryRaw<{ name: string; createdAt: Date }[]>`
      SELECT "name", "createdAt" FROM "ArticleCategory" WHERE "id" = ${categoryId}`;
    const [model] = await db.$queryRaw<{ categoryId: string }[]>`
      SELECT "categoryId" FROM "ArticleModel" WHERE "id" = ${modelId}`;
    const [variant] = await db.$queryRaw<{ articleModelId: string }[]>`
      SELECT "articleModelId" FROM "ArticleVariant" WHERE "id" = ${variantId}`;
    const colours = await db.$queryRaw<{ colourId: string }[]>`
      SELECT "colourId" FROM "ArticleModelColour" WHERE "articleModelId" = ${modelId}`;

    expect(category.name).toBe("Chaussons");
    expect(category.createdAt).toBeInstanceOf(Date);
    // The legacy category trigger still turns the old value into the key.
    expect(model.categoryId).toBe(startingCategoryIds.TOP);
    expect(variant.articleModelId).toBe(modelId);
    expect(colours).toEqual([{ colourId: red }]);
  });

  test("a legacy category update still moves the key", async () => {
    const modelId = await oldModel();
    await db.$executeRaw`
      UPDATE "CostumeModel" SET "category" = 'BOTTOM' WHERE "id" = ${modelId}`;

    const [{ categoryId }] = await db.$queryRaw<{ categoryId: string }[]>`
      SELECT "categoryId" FROM "ArticleModel" WHERE "id" = ${modelId}`;
    expect(categoryId).toBe(startingCategoryIds.BOTTOM);
  });

  test("a stock update through the view keeps its guard", async () => {
    const modelId = await oldModel();
    const variantId = await oldVariant(modelId, {
      totalQty: 2,
      availableQty: 2,
    });
    const take = () => db.$executeRaw`
      UPDATE "Variant" SET "availableQty" = "availableQty" - 1
       WHERE "id" = ${variantId} AND "availableQty" >= 1`;

    expect(await take()).toBe(1);
    expect(await take()).toBe(1);
    expect(await take()).toBe(0);
    const [{ availableQty }] = await db.$queryRaw<{ availableQty: number }[]>`
      SELECT "availableQty" FROM "ArticleVariant" WHERE "id" = ${variantId}`;
    expect(availableQty).toBe(0);
  });

  test("the table's checks still refuse a write made through a view", async () => {
    const modelId = await oldModel();
    const variantId = await oldVariant(modelId, {
      totalQty: 2,
      availableQty: 2,
    });

    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "Variant" SET "availableQty" = 3 WHERE "id" = ${variantId}`,
      ),
    ).toBe("23514 ArticleVariant_stock_check");
    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "CostumeModel" SET "name" = ' ' WHERE "id" = ${modelId}`,
      ),
    ).toBe("23514 ArticleModel_name_check");
    expect(await refusalOf(() => oldVariant(modelId, { sizeValue: "S" }))).toBe(
      "23505 ArticleVariant_articleModelId_sizeValue_key",
    );
  });

  test("a delete through a view reaches the table", async () => {
    const modelId = await oldModel();
    const variantId = await oldVariant(modelId);
    await db.$executeRaw`
      INSERT INTO "CostumeModelColour" ("costumeModelId", "colourId")
      VALUES (${modelId}, ${red})`;

    await db.$executeRaw`
      DELETE FROM "CostumeModelColour"
       WHERE "costumeModelId" = ${modelId} AND "colourId" = ${red}`;
    await db.$executeRaw`DELETE FROM "Variant" WHERE "id" = ${variantId}`;

    const [{ colours, variants }] = await db.$queryRaw<
      { colours: number; variants: number }[]
    >`
      SELECT (SELECT count(*)::int FROM "ArticleModelColour") AS "colours",
             (SELECT count(*)::int FROM "ArticleVariant") AS "variants"`;
    expect({ colours, variants }).toEqual({ colours: 0, variants: 0 });
  });

  test("ON CONFLICT upserts work on the primary key and on a unique index", async () => {
    const modelId = await oldModel();
    const variantId = await oldVariant(modelId, {
      sizeValue: "S",
      totalQty: 2,
      availableQty: 2,
    });
    const upsert = (id: string, conflict: "id" | "size", totalQty: number) =>
      conflict === "id"
        ? db.$executeRaw`
            INSERT INTO "Variant" ("id", "costumeModelId", "sizeValue", "sizeType",
              "sortOrder", "totalQty", "availableQty", "updatedAt")
            VALUES (${id}, ${modelId}, 'S', 'LETTER'::"SizeType", 0, ${totalQty}, 1, now())
            ON CONFLICT ("id") DO UPDATE SET "totalQty" = EXCLUDED."totalQty"`
        : db.$executeRaw`
            INSERT INTO "Variant" ("id", "costumeModelId", "sizeValue", "sizeType",
              "sortOrder", "totalQty", "availableQty", "updatedAt")
            VALUES (${id}, ${modelId}, 'S', 'LETTER'::"SizeType", 0, ${totalQty}, 1, now())
            ON CONFLICT ("costumeModelId", "sizeValue")
            DO UPDATE SET "totalQty" = EXCLUDED."totalQty"`;

    expect(await upsert(variantId, "id", 3)).toBe(1);
    expect(await upsert(randomUUID(), "size", 4)).toBe(1);
    expect(
      await db.$executeRaw`
        INSERT INTO "Variant" ("id", "costumeModelId", "sizeValue", "sizeType",
          "sortOrder", "totalQty", "availableQty", "updatedAt")
        VALUES (${randomUUID()}, ${modelId}, 'S', 'LETTER'::"SizeType", 0, 9, 1, now())
        ON CONFLICT DO NOTHING`,
    ).toBe(0);

    const rows = await db.$queryRaw<{ id: string; totalQty: number }[]>`
      SELECT "id", "totalQty" FROM "ArticleVariant"`;
    expect(rows).toEqual([{ id: variantId, totalQty: 4 }]);

    const addColour = () =>
      db.$executeRaw`
        INSERT INTO "CostumeModelColour" ("costumeModelId", "colourId")
        VALUES (${modelId}, ${green})
        ON CONFLICT ("costumeModelId", "colourId") DO NOTHING`;
    expect(await addColour()).toBe(1);
    expect(await addColour()).toBe(0);
  });
});

describe("row locks of the previous release", () => {
  // The locks are what keep two reservations from taking the same stock
  // (docs/TECHNICAL_PLAN.md, stock rules): a lock taken through a view must
  // land on the table's row, where the new release's own locks look for it.
  async function lockedThroughViews(
    lock: string,
    lockParam: string,
    table: string,
    id: string,
  ) {
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    const other = new Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    await other.connect();
    try {
      await holder.query("BEGIN");
      await holder.query(lock, [lockParam]);
      await other.query("BEGIN");
      const attempt = await other
        .query(`SELECT 1 FROM "${table}" WHERE "id" = $1 FOR UPDATE NOWAIT`, [
          id,
        ])
        .then(
          () => "got the lock",
          (error: { code?: string }) => error.code,
        );
      return attempt;
    } finally {
      await other.query("ROLLBACK").catch(() => {});
      await holder.query("ROLLBACK").catch(() => {});
      await holder.end();
      await other.end();
    }
  }

  test("SELECT … FOR UPDATE through a view locks the table's row", async () => {
    const modelId = await oldModel();
    const variantId = await oldVariant(modelId);

    expect(
      await lockedThroughViews(
        `SELECT "availableQty" FROM "Variant" WHERE "id" = $1 FOR UPDATE`,
        variantId,
        "ArticleVariant",
        variantId,
      ),
    ).toBe("55P03");
    expect(
      await lockedThroughViews(
        `SELECT "archivedAt" FROM "CostumeModel" WHERE "id" = $1 FOR UPDATE`,
        modelId,
        "ArticleModel",
        modelId,
      ),
    ).toBe("55P03");
  });

  test("SELECT … FOR SHARE OF an alias of a joined view locks the model's row", async () => {
    const modelId = await oldModel();
    const variantId = await oldVariant(modelId);

    expect(
      await lockedThroughViews(
        `SELECT 1 FROM "Variant" "v"
           JOIN "CostumeModel" "m" ON "m"."id" = "v"."costumeModelId"
          WHERE "v"."id" = $1
            FOR SHARE OF "m"`,
        variantId,
        "ArticleModel",
        modelId,
      ),
    ).toBe("55P03");
  });
});
