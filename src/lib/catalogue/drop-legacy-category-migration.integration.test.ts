// The legacy category goes without taking an article or its category with it
// (docs/DECISIONS.md, 085). The shared test database is migrated while empty,
// so this replays the migrations before the drop on a scratch database, fills
// it with articles, applies the drop and compares. `prisma migrate diff` does
// not see triggers or functions, so the last test notices one left behind.
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { resetSchema } from "@/lib/core/database-reset";
import { db } from "@/lib/core/db";
import {
  createDatabaseIfMissing,
  databaseName,
} from "@/lib/core/migration-check";

const migration = "20261230000000_drop_legacy_category";
const migrationsDir = new URL("../../../prisma/migrations/", import.meta.url);

function migrationSql(name: string) {
  return readFileSync(new URL(`${name}/migration.sql`, migrationsDir), "utf8");
}

const scratchUrl = new URL(process.env.DATABASE_URL ?? "");
scratchUrl.pathname = `/${databaseName(scratchUrl.href)}_legacy_category`;
scratchUrl.search = "";

let client: Client;

beforeAll(async () => {
  const admin = new Client({
    connectionString: Object.assign(new URL(scratchUrl.href), {
      pathname: "/postgres",
    }).href,
  });
  await admin.connect();
  try {
    await createDatabaseIfMissing(admin, databaseName(scratchUrl.href));
  } finally {
    await admin.end();
  }
  client = new Client({ connectionString: scratchUrl.href });
  await client.connect();
  await resetSchema(client, "public");
});

afterAll(async () => {
  await client?.end();
});

test("every article keeps its category and its other columns", async () => {
  const before = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .filter((name) => name < migration)
    .sort();
  for (const name of before) {
    await client.query(migrationSql(name));
  }

  const [old, recent] = [randomUUID(), randomUUID()];
  // One article written through the legacy column, whose trigger filled the
  // key, and one written since, which leaves the column empty.
  await client.query(
    `INSERT INTO "ArticleModel" ("id", "name", "category", "photoKey", "updatedAt")
     VALUES ($1, 'Tutu rose', 'TOP', 'photos/a', now())`,
    [old],
  );
  await client.query(
    `INSERT INTO "ArticleModel" ("id", "name", "categoryId", "stockByColour", "updatedAt")
     VALUES ($1, 'Short noir', $2, true, now())`,
    [recent, startingCategoryIds.BOTTOM],
  );
  const { rows: expected } = await client.query(
    `SELECT to_jsonb(t) - 'category' AS r FROM "ArticleModel" t ORDER BY "id"`,
  );

  await client.query(migrationSql(migration));

  const { rows: found } = await client.query(
    `SELECT to_jsonb(t) AS r FROM "ArticleModel" t ORDER BY "id"`,
  );
  expect(found).toEqual(expected);
  const { rows: keys } = await client.query(
    `SELECT "id", "categoryId" FROM "ArticleModel"`,
  );
  expect(new Map(keys.map(({ id, categoryId }) => [id, categoryId]))).toEqual(
    new Map([
      [old, startingCategoryIds.TOP],
      [recent, startingCategoryIds.BOTTOM],
    ]),
  );
});

test("nothing of the legacy category or of the old names is left", async () => {
  const columns = await db.$queryRaw<{ name: string }[]>`
    SELECT attname AS "name" FROM pg_attribute
     WHERE attrelid = '"ArticleModel"'::regclass
       AND attnum > 0 AND NOT attisdropped`;
  expect(columns.map(({ name }) => name)).toContain("categoryId");
  expect(columns.map(({ name }) => name)).not.toContain("category");

  const triggers = await db.$queryRaw<{ name: string }[]>`
    SELECT tgname AS "name" FROM pg_trigger
     WHERE NOT tgisinternal AND tgrelid = '"ArticleModel"'::regclass`;
  expect(triggers).toEqual([]);

  const leftovers = await db.$queryRaw<{ name: string }[]>`
    SELECT proname::text AS "name" FROM pg_proc
     WHERE pronamespace = current_schema()::regnamespace
       AND proname LIKE '%from_legacy'
    UNION ALL
    SELECT typname::text FROM pg_type
     WHERE typnamespace = current_schema()::regnamespace
       AND typname = 'Category'
    UNION ALL
    SELECT relname::text FROM pg_class
     WHERE relnamespace = current_schema()::regnamespace
       AND (relname ILIKE '%costume%' OR relname = 'Variant')`;
  expect(leftovers).toEqual([]);
});
