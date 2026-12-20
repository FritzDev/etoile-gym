// The stock-by-colour migration keeps every row and every quantity
// (docs/DECISIONS.md, 079), and the release before it keeps working through
// the "Variant" view. The shared test database is migrated while empty, so
// this replays the migrations before it on a scratch database, fills it the way
// the previous release did, applies the migration and compares.
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { startingColourIds } from "@/lib/catalogue/colors";
import { resetSchema } from "@/lib/core/database-reset";
import {
  createDatabaseIfMissing,
  databaseName,
} from "@/lib/core/migration-check";

const migration = "20261220000000_stock_by_colour";
const migrationsDir = new URL("../../../prisma/migrations/", import.meta.url);

function migrationSql(name: string) {
  return readFileSync(new URL(`${name}/migration.sql`, migrationsDir), "utf8");
}

const scratchUrl = new URL(process.env.DATABASE_URL ?? "");
scratchUrl.pathname = `/${databaseName(scratchUrl.href)}_stock_colour`;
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

async function rows(sql: string) {
  const { rows } = await client.query(sql);
  return rows;
}

async function refusal(sql: string, values: unknown[]) {
  await client.query("BEGIN");
  try {
    await client.query(sql, values);
    return "accepted";
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  } finally {
    await client.query("ROLLBACK");
  }
}

test("every row and every quantity survives, and the previous release still writes", async () => {
  const before = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .filter((name) => name < migration)
    .sort();
  for (const name of before) {
    await client.query(migrationSql(name));
  }

  const [tops, bottoms] = [randomUUID(), randomUUID()];
  const variants = [randomUUID(), randomUUID(), randomUUID()];
  const [coach, team, reservation] = [randomUUID(), randomUUID(), randomUUID()];
  await client.query(
    `INSERT INTO "ArticleModel" ("id", "name", "categoryId", "updatedAt")
     VALUES ($1, 'Tutu rose', $3, now()), ($2, 'Short noir', $3, now())`,
    [tops, bottoms, startingCategoryIds.TOP],
  );
  await client.query(
    `INSERT INTO "ArticleVariant" ("id", "articleModelId", "sizeValue", "sizeType",
       "sortOrder", "totalQty", "availableQty", "updatedAt")
     VALUES ($1, $4, 'S', 'LETTER', 0, 5, 3, now()),
            ($2, $4, 'M', 'LETTER', 1, 4, 4, now()),
            ($3, $5, 'CUSTOM', 'CUSTOM', 0, 1, 0, now())`,
    [...variants, tops, bottoms],
  );
  await client.query(
    `INSERT INTO "ArticleModelColour" ("articleModelId", "colourId")
     VALUES ($1, $2)`,
    [tops, startingColourIds.RED],
  );
  await client.query(
    `INSERT INTO "User" ("id", "name", "email", "updatedAt")
     VALUES ($1, 'Camille Exemple', 'camille@example.com', now())`,
    [coach],
  );
  await client.query(
    `INSERT INTO "Team" ("id", "name", "updatedAt") VALUES ($1, 'Équipe A', now())`,
    [team],
  );
  await client.query(
    `INSERT INTO "Reservation" ("id", "coachId", "teamId", "teamName",
       "submissionId", "confirmationResult", "updatedAt")
     VALUES ($1, $2, $3, 'Équipe A', $4, '{}', now())`,
    [reservation, coach, team, randomUUID()],
  );
  await client.query(
    `INSERT INTO "ReservationLine" ("id", "reservationId", "variantId", "quantity")
     VALUES ($1, $2, $3, 2)`,
    [randomUUID(), reservation, variants[0]],
  );

  const snapshot = {
    models: await rows(
      `SELECT to_jsonb(t) AS r FROM "ArticleModel" t ORDER BY "id"`,
    ),
    variants: await rows(
      `SELECT to_jsonb(t) AS r FROM "ArticleVariant" t ORDER BY "id"`,
    ),
    lines: await rows(
      `SELECT to_jsonb(t) AS r FROM "ReservationLine" t ORDER BY "id"`,
    ),
  };
  expect(snapshot.variants).toHaveLength(3);

  await client.query(migrationSql(migration));

  // Every old column keeps its value; the new ones are false and null.
  const after = await rows(
    `SELECT to_jsonb(t) AS r FROM "ArticleVariant" t ORDER BY "id"`,
  );
  expect(after).toEqual(
    snapshot.variants.map(({ r }) => ({ r: { ...r, colourId: null } })),
  );
  expect(
    await rows(`SELECT to_jsonb(t) AS r FROM "ArticleModel" t ORDER BY "id"`),
  ).toEqual(
    snapshot.models.map(({ r }) => ({ r: { ...r, stockByColour: false } })),
  );
  expect(
    await rows(
      `SELECT to_jsonb(t) AS r FROM "ReservationLine" t ORDER BY "id"`,
    ),
  ).toEqual(snapshot.lines);
  expect(
    await rows(
      `SELECT sum("totalQty")::int AS total, sum("availableQty")::int AS available
         FROM "ArticleVariant"`,
    ),
  ).toEqual([{ total: 10, available: 7 }]);

  // The previous release writes through its view: no colour, and a size is
  // still refused twice.
  const insertOld = `INSERT INTO "Variant" ("id", "costumeModelId", "sizeValue",
       "sizeType", "sortOrder", "totalQty", "availableQty", "updatedAt")
     VALUES ($1, $2, $3, 'LETTER', 2, 1, 1, now())`;
  expect(await refusal(insertOld, [randomUUID(), tops, "L"])).toBe("accepted");
  await client.query(insertOld, [randomUUID(), tops, "L"]);
  expect(await refusal(insertOld, [randomUUID(), tops, "L"])).toBe("23505");
});
