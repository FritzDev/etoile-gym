// The categories migration inserts the four starting categories, points every
// old category value at its row, and keeps the previous release's writes
// working through a trigger (docs/DECISIONS.md, 067). The test databases are
// migrated while empty, so this runs the migration's own SQL between its
// markers against a scratch schema: nothing else proves the insert, the
// backfill and the trigger agree with src/lib/catalogue/categories.ts.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { expect, test } from "vitest";
import {
  type StartingCategoryKey,
  startingCategories,
  startingCategoryIds,
} from "@/lib/catalogue/categories";

const migration = readFileSync(
  new URL(
    "../../../prisma/migrations/20261215000000_costume_categories/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

function block(name: string) {
  const start = `-- --- ${name}:start`;
  const end = `-- --- ${name}:end`;
  const from = migration.indexOf(start);
  const to = migration.indexOf(end);
  if (from < 0 || to < from) {
    throw new Error(`The migration's ${name} markers are missing.`);
  }
  return migration.slice(from + start.length, to).trim();
}

async function withScratchSchema(
  run: (client: Client, schema: string) => Promise<void>,
) {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const schema = `categories_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    // The scratch tables stand for the ones the migration writes: the
    // categories it inserts, and the model table the previous release wrote,
    // with the old category column and the new key the trigger fills.
    await client.query(`
      CREATE TABLE "${schema}"."CostumeCategory" (
        "id" TEXT PRIMARY KEY,
        "name" TEXT NOT NULL,
        "symbol" TEXT NOT NULL,
        "sortOrder" INTEGER NOT NULL,
        "deactivatedAt" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMPTZ NOT NULL
      )`);
    await client.query(`
      CREATE TABLE "${schema}"."CostumeModel" (
        "id" TEXT PRIMARY KEY,
        "name" TEXT NOT NULL,
        "category" TEXT,
        "categoryId" TEXT
      )`);
    await client.query(`SET search_path TO "${schema}", public`);
    await run(client, schema);
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
}

test("inserts the four starting categories with their fixed ids and names", async () => {
  await withScratchSchema(async (client) => {
    await client.query(block("categories"));

    const { rows } = await client.query<{
      id: string;
      name: string;
      symbol: string;
      sortOrder: number;
    }>(
      'SELECT "id", "name", "symbol", "sortOrder" FROM "CostumeCategory" ORDER BY "sortOrder"',
    );
    expect(rows).toEqual(
      startingCategories.map(({ id, name, symbol, sortOrder }) => ({
        id,
        name,
        symbol,
        sortOrder,
      })),
    );
  });
});

test("points every old category value at the row of the same name", async () => {
  await withScratchSchema(async (client) => {
    await client.query(block("categories"));
    const oldValues: StartingCategoryKey[] = [
      "BOTTOM",
      "TOP",
      "DRESS_JUMPSUIT",
    ];
    await client.query(
      `INSERT INTO "CostumeModel" ("id", "name", "category")
       SELECT 'model-' || value, name, value FROM unnest($1::text[], $2::text[]) AS t(value, name)`,
      [oldValues, oldValues.map((value) => `Costume ${value}`)],
    );

    await client.query(block("backfill"));

    const { rows } = await client.query<{
      category: string;
      categoryId: string | null;
    }>('SELECT "category", "categoryId" FROM "CostumeModel"');
    for (const { category, categoryId } of rows) {
      expect({ category, categoryId }).toEqual({
        category,
        categoryId: startingCategoryIds[category as StartingCategoryKey],
      });
    }
    expect(rows).toHaveLength(3);
  });
});

test("the trigger keeps the previous release's writes flowing into the key", async () => {
  await withScratchSchema(async (client) => {
    await client.query(block("categories"));
    await client.query(block("backfill"));
    await client.query(block("trigger"));

    // An insert written as the previous release writes one: the old column
    // only, no key.
    await client.query(
      `INSERT INTO "CostumeModel" ("id", "name", "category")
       VALUES ('insert', 'Tutus', 'BOTTOM')`,
    );
    const inserted = await client.query<{
      categoryId: string | null;
    }>('SELECT "categoryId" FROM "CostumeModel" WHERE "id" = \'insert\'');
    expect(inserted.rows[0]?.categoryId).toBe(startingCategoryIds.BOTTOM);

    // A category update written as the previous release writes one: the key
    // follows the old column.
    await client.query(
      `UPDATE "CostumeModel" SET "category" = 'TOP' WHERE "id" = 'insert'`,
    );
    const updated = await client.query<{ categoryId: string | null }>(
      'SELECT "categoryId" FROM "CostumeModel" WHERE "id" = \'insert\'',
    );
    expect(updated.rows[0]?.categoryId).toBe(startingCategoryIds.TOP);

    // An update that does not touch the category column leaves the key alone.
    await client.query(
      `UPDATE "CostumeModel" SET "name" = 'Tutus blancs' WHERE "id" = 'insert'`,
    );
    const renamed = await client.query<{ categoryId: string | null }>(
      'SELECT "categoryId" FROM "CostumeModel" WHERE "id" = \'insert\'',
    );
    expect(renamed.rows[0]?.categoryId).toBe(startingCategoryIds.TOP);

    // A write of the new release names its key and leaves the old column
    // empty: the trigger does not touch it.
    await client.query(
      `INSERT INTO "CostumeModel" ("id", "name", "categoryId")
       VALUES ('new-release', 'Jupes', '${startingCategoryIds.DRESS_JUMPSUIT}')`,
    );
    const newRelease = await client.query<{
      category: string | null;
      categoryId: string | null;
    }>(
      'SELECT "category", "categoryId" FROM "CostumeModel" WHERE "id" = \'new-release\'',
    );
    expect(newRelease.rows[0]).toEqual({
      category: null,
      categoryId: startingCategoryIds.DRESS_JUMPSUIT,
    });
  });
});

// The trigger on the real database: the previous release's inserts and updates
// keep working, and every row holds one key. The scratch schema above cannot
// prove the constraint the migration adds at the same time.
test("the migrated database accepts the previous release's writes", async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    const id = randomUUID();
    await client.query(
      `INSERT INTO "CostumeModel" ("id", "name", "category", "updatedAt")
       VALUES ($1, 'Tutus du défilé', 'BOTTOM', now())`,
      [id],
    );
    const inserted = await client.query<{ categoryId: string | null }>(
      'SELECT "categoryId" FROM "CostumeModel" WHERE "id" = $1',
      [id],
    );
    expect(inserted.rows[0]?.categoryId).toBe(startingCategoryIds.BOTTOM);

    await client.query(
      `UPDATE "CostumeModel" SET "category" = 'TOP' WHERE "id" = $1`,
      [id],
    );
    const updated = await client.query<{ categoryId: string | null }>(
      'SELECT "categoryId" FROM "CostumeModel" WHERE "id" = $1',
      [id],
    );
    expect(updated.rows[0]?.categoryId).toBe(startingCategoryIds.TOP);
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});
