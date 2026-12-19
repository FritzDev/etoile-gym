// The rename migration moves no data (docs/DECISIONS.md, 078), and a database
// that already holds articles, stock and a reservation must come out of it with
// every row. The shared test database is migrated while empty, so this replays
// the migrations before the rename on a scratch database, fills it the way the
// previous release did (with its table names), applies the rename and compares.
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

const renameMigration = "20261219000000_rename_costume_to_article";
const migrationsDir = new URL("../../../prisma/migrations/", import.meta.url);

function migrationSql(name: string) {
  return readFileSync(new URL(`${name}/migration.sql`, migrationsDir), "utf8");
}

const scratchUrl = new URL(process.env.DATABASE_URL ?? "");
scratchUrl.pathname = `/${databaseName(scratchUrl.href)}_rename`;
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

test("every row survives the rename, with its id, its stock and its links", async () => {
  const before = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .filter((name) => name < renameMigration)
    .sort();
  for (const name of before) {
    await client.query(migrationSql(name));
  }

  const [tops, bottoms] = [randomUUID(), randomUUID()];
  const [coach, team, reservation] = [randomUUID(), randomUUID(), randomUUID()];
  const variants = [randomUUID(), randomUUID(), randomUUID()];
  await client.query(
    `INSERT INTO "CostumeModel" ("id", "name", "category", "photoKey", "updatedAt")
     VALUES ($1, 'Tutu rose', 'TOP', 'photos/a', now()),
            ($2, 'Short noir', 'BOTTOM', NULL, now())`,
    [tops, bottoms],
  );
  await client.query(
    `INSERT INTO "Variant" ("id", "costumeModelId", "sizeValue", "sizeType",
       "sortOrder", "totalQty", "availableQty", "updatedAt")
     VALUES ($1, $4, 'S', 'LETTER', 0, 5, 3, now()),
            ($2, $4, 'M', 'LETTER', 1, 4, 4, now()),
            ($3, $5, 'CUSTOM', 'CUSTOM', 0, 1, 0, now())`,
    [...variants, tops, bottoms],
  );
  await client.query(
    `INSERT INTO "CostumeModelColour" ("costumeModelId", "colourId")
     VALUES ($1, $3), ($1, $4), ($2, $3)`,
    [tops, bottoms, startingColourIds.RED, startingColourIds.GREEN],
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

  const old = {
    categories: await rows(
      `SELECT to_jsonb(t) AS r FROM "CostumeCategory" t ORDER BY "id"`,
    ),
    models: await rows(
      `SELECT to_jsonb(t) AS r FROM "CostumeModel" t ORDER BY "id"`,
    ),
    colours: await rows(
      `SELECT to_jsonb(t) AS r FROM "CostumeModelColour" t ORDER BY 1`,
    ),
    variants: await rows(
      `SELECT to_jsonb(t) - 'costumeModelId' ||
         jsonb_build_object('articleModelId', t."costumeModelId") AS r
         FROM "Variant" t ORDER BY "id"`,
    ),
  };
  expect(old.models).toHaveLength(2);
  expect(old.categories).toHaveLength(4);

  await client.query(migrationSql(renameMigration));

  expect(
    await rows(
      `SELECT to_jsonb(t) AS r FROM "ArticleCategory" t ORDER BY "id"`,
    ),
  ).toEqual(old.categories);
  expect(
    await rows(`SELECT to_jsonb(t) AS r FROM "ArticleModel" t ORDER BY "id"`),
  ).toEqual(old.models);
  expect(
    await rows(`SELECT to_jsonb(t) AS r FROM "ArticleVariant" t ORDER BY "id"`),
  ).toEqual(old.variants);
  expect(
    await rows(
      `SELECT to_jsonb(t) - 'articleModelId' ||
         jsonb_build_object('costumeModelId', t."articleModelId") AS r
         FROM "ArticleModelColour" t ORDER BY 1`,
    ),
  ).toEqual(old.colours);

  // The views show the same rows to the previous release.
  expect(
    await rows(`SELECT to_jsonb(t) AS r FROM "CostumeModel" t ORDER BY "id"`),
  ).toEqual(old.models);
  expect(
    await rows(
      `SELECT to_jsonb(t) - 'costumeModelId' ||
         jsonb_build_object('articleModelId', t."costumeModelId") AS r
         FROM "Variant" t ORDER BY "id"`,
    ),
  ).toEqual(old.variants);

  // The reservation line still points at its variant, and the keys the
  // categories gave the models are untouched.
  expect(
    await rows(
      `SELECT l."quantity", v."sizeValue", m."categoryId"
         FROM "ReservationLine" l
         JOIN "ArticleVariant" v ON v."id" = l."variantId"
         JOIN "ArticleModel" m ON m."id" = v."articleModelId"`,
    ),
  ).toEqual([
    { quantity: 2, sizeValue: "S", categoryId: startingCategoryIds.TOP },
  ]);
});
