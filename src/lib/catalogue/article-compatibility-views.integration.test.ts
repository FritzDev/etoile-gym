// The previous release names the tables « CostumeModel », « CostumeCategory »,
// « CostumeModelColour » and « Variant », and the column « costumeModelId ». It
// keeps serving while a release migrates, so the rename migration leaves a
// view under each old name (docs/DECISIONS.md, 078). These tests run the kinds
// of reads and writes the previous release makes, with its names, and look at
// the new tables: raw SQL, because the kinds of statements are what matters.
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { Client } from "pg";
import { beforeEach, describe, expect, test } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { startingColourIds } from "@/lib/catalogue/colors";
import { db } from "@/lib/core/db";
import {
  createArticleModel,
  createVariant,
} from "../../../tests/support/article-records";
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

// What the previous release reads of a variant: the view has no colour.
const oldVariantColumns = {
  id: true,
  articleModelId: true,
  sizeValue: true,
  sizeType: true,
  sortOrder: true,
  totalQty: true,
  availableQty: true,
} as const;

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
      "23505 ArticleVariant_articleModelId_sizeValue_colourId_key",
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

  test("ON CONFLICT upserts work on the primary key, and DO NOTHING on the unique index", async () => {
    const modelId = await oldModel();
    const variantId = await oldVariant(modelId, {
      sizeValue: "S",
      totalQty: 2,
      availableQty: 2,
    });
    // A size is unique per model and colour (docs/DECISIONS.md, 079) and the
    // view has no colour column, so the previous release cannot name an
    // ON CONFLICT on the size: none does. Its upsert is on the key.
    const upsert = (id: string, totalQty: number) =>
      db.$executeRaw`
        INSERT INTO "Variant" ("id", "costumeModelId", "sizeValue", "sizeType",
          "sortOrder", "totalQty", "availableQty", "updatedAt")
        VALUES (${id}, ${modelId}, 'S', 'LETTER'::"SizeType", 0, ${totalQty}, 1, now())
        ON CONFLICT ("id") DO UPDATE SET "totalQty" = EXCLUDED."totalQty"`;

    expect(await upsert(variantId, 3)).toBe(1);
    // A new key with a taken size meets the unique index: no row, no error.
    expect(
      await db.$executeRaw`
        INSERT INTO "Variant" ("id", "costumeModelId", "sizeValue", "sizeType",
          "sortOrder", "totalQty", "availableQty", "updatedAt")
        VALUES (${randomUUID()}, ${modelId}, 'S', 'LETTER'::"SizeType", 0, 9, 1, now())
        ON CONFLICT DO NOTHING`,
    ).toBe(0);

    const rows = await db.$queryRaw<{ id: string; totalQty: number }[]>`
      SELECT "id", "totalQty" FROM "ArticleVariant"`;
    expect(rows).toEqual([{ id: variantId, totalQty: 3 }]);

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

// The statements above are hand-written. These are the ones Prisma really
// emits: they are recorded from the current client's query log, then sent to
// the views under the old names, the way the previous release (which names
// the old tables and « costumeModelId ») sends them.
describe("statements Prisma emits, sent under the old names", () => {
  type Statement = { query: string; params: unknown[] };

  async function recorded(run: (client: PrismaClient) => Promise<unknown>) {
    const client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
      log: [{ emit: "event", level: "query" }],
    });
    const statements: Statement[] = [];
    client.$on("query", (event) => {
      if (/^\s*(SELECT|INSERT|UPDATE|DELETE)\b/i.test(event.query)) {
        statements.push({
          query: event.query,
          params: JSON.parse(event.params) as unknown[],
        });
      }
    });
    try {
      await run(client);
    } finally {
      await client.$disconnect();
    }
    return statements;
  }

  function underOldNames(query: string) {
    return query
      .replaceAll('"ArticleVariant"', '"Variant"')
      .replaceAll('"ArticleModelColour"', '"CostumeModelColour"')
      .replaceAll('"ArticleModel"', '"CostumeModel"')
      .replaceAll('"ArticleCategory"', '"CostumeCategory"')
      .replaceAll('"articleModelId"', '"costumeModelId"');
  }

  // Sends the statements one by one; the last statement's answer is returned:
  // the rows of a statement that returns some, else the number of rows hit.
  async function send(statements: Statement[]) {
    let answer: unknown;
    for (const { query, params } of statements) {
      const old = underOldNames(query);
      answer = /^\s*SELECT\b|\bRETURNING\b/i.test(old)
        ? await db.$queryRawUnsafe(old, ...params)
        : await db.$executeRawUnsafe(old, ...params);
    }
    return answer;
  }

  test("the stock decrement with the model filter changes one row and stops at its guard", async () => {
    const model = await createArticleModel(db);
    const variant = await createVariant(db, {
      articleModelId: model.id,
      totalQty: 1,
    });
    const decrement = (client: PrismaClient) =>
      client.variant.updateMany({
        where: {
          id: variant.id,
          availableQty: { gte: 1 },
          archivedAt: null,
          articleModel: { archivedAt: null },
        },
        data: { availableQty: { decrement: 1 } },
      });
    const statements = await recorded(decrement);
    // The shape that matters: an UPDATE whose WHERE holds the model subquery.
    const update = statements.find(({ query }) => /^\s*UPDATE/i.test(query));
    expect(update?.query).toContain('"ArticleModel"');

    const available = async () =>
      (
        await db.$queryRaw<{ availableQty: number }[]>`
          SELECT "availableQty" FROM "ArticleVariant" WHERE "id" = ${variant.id}`
      )[0].availableQty;
    expect(await available()).toBe(0);

    // Out of stock: the guard stops the update.
    expect(await send(statements)).toBe(0);
    expect(await available()).toBe(0);

    await db.$executeRaw`
      UPDATE "ArticleVariant" SET "availableQty" = 1 WHERE "id" = ${variant.id}`;
    expect(await send(statements)).toBe(1);
    expect(await available()).toBe(0);

    // An archived model stops it too.
    await db.$executeRaw`
      UPDATE "ArticleVariant" SET "availableQty" = 1 WHERE "id" = ${variant.id}`;
    await db.$executeRaw`
      UPDATE "ArticleModel" SET "archivedAt" = now() WHERE "id" = ${model.id}`;
    expect(await send(statements)).toBe(0);
    expect(await available()).toBe(1);
  });

  test("variant create and upsert end in RETURNING and return the row through the view", async () => {
    const model = await createArticleModel(db);
    const data = {
      articleModelId: model.id,
      sizeValue: "S",
      sizeType: "LETTER" as const,
      sortOrder: 0,
      totalQty: 4,
      availableQty: 4,
    };

    const upsertId = randomUUID();
    // The columns of the previous release: the view has no newer one.
    const created = await recorded((client) =>
      client.variant.create({ data, select: oldVariantColumns }),
    );
    expect(created.some(({ query }) => /RETURNING/i.test(query))).toBe(true);
    await db.$executeRaw`DELETE FROM "ArticleVariant" WHERE "articleModelId" = ${model.id}`;
    const createdRows = (await send(created)) as { costumeModelId: string }[];
    expect(createdRows).toHaveLength(1);
    expect(createdRows[0].costumeModelId).toBe(model.id);

    const upserted = await recorded((client) =>
      client.variant.upsert({
        // By the key: a size is unique per model and colour (docs/DECISIONS.md,
        // 079), and the view has no colour column, so an upsert on the size
        // names a column the previous release cannot send. No release has one.
        where: { id: upsertId },
        create: { ...data, id: upsertId, sizeValue: "M" },
        update: { totalQty: 9 },
        select: oldVariantColumns,
      }),
    );
    expect(upserted.some(({ query }) => /RETURNING/i.test(query))).toBe(true);
    await db.$executeRaw`
      DELETE FROM "ArticleVariant" WHERE "articleModelId" = ${model.id} AND "sizeValue" = 'M'`;
    // The create path through the view, then the update path, on the row it made.
    const insertedRows = (await send(upserted)) as { totalQty: number }[];
    expect(insertedRows).toHaveLength(1);
    expect(insertedRows[0].totalQty).toBe(4);
    const updatedRows = (await send(upserted)) as { totalQty: number }[];
    expect(updatedRows.at(-1)?.totalQty).toBe(9);
    const [{ count }] = await db.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS "count" FROM "ArticleVariant"
       WHERE "articleModelId" = ${model.id} AND "sizeValue" = 'M'`;
    expect(count).toBe(1);
  });

  test("model and colour creates end in RETURNING and return the row through the view", async () => {
    const model = await createArticleModel(db);
    const colourRows = await recorded((client) =>
      client.articleModelColour.create({
        data: { articleModelId: model.id, colourId: green },
      }),
    );
    expect(colourRows.some(({ query }) => /RETURNING/i.test(query))).toBe(true);
    await db.$executeRaw`DELETE FROM "ArticleModelColour" WHERE "articleModelId" = ${model.id}`;
    expect(await send(colourRows)).toEqual([
      { costumeModelId: model.id, colourId: green },
    ]);

    // Written as the previous release wrote it: today's client also names the
    // stock-by-colour flag, which the view does not have (docs/DECISIONS.md, 079).
    const modelRows = await db.$queryRaw<{ name: string }[]>`
      INSERT INTO "CostumeModel" ("id", "name", "category", "categoryId", "updatedAt")
      VALUES (${randomUUID()}, 'Tutu', 'TOP'::"Category",
        ${startingCategoryIds.TOP}, now())
      RETURNING "id", "name", "categoryId"`;
    await db.$executeRaw`DELETE FROM "ArticleModel" WHERE "name" = 'Tutu'`;
    expect(modelRows).toHaveLength(1);
    expect(modelRows[0].name).toBe("Tutu");
  });
});
