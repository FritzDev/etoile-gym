// The colours migration inserts the 17 starting colours and points every old
// VariantColor row at its new row (docs/DECISIONS.md, 036). The test databases
// are migrated while empty, so this runs the migration's own SQL between its
// markers against a scratch schema: nothing else proves the insert and the
// backfill agree with src/lib/catalogue/colors.ts.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { expect, test } from "vitest";
import {
  type StartingColourKey,
  startingColourIds,
  startingColours,
} from "@/lib/catalogue/colors";

const migration = readFileSync(
  new URL(
    "../../../prisma/migrations/20261202120000_admin_colours/migration.sql",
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
  const schema = `colours_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`
      CREATE TABLE "${schema}"."Colour" (
        "id" TEXT PRIMARY KEY,
        "name" TEXT NOT NULL,
        "hex" TEXT NOT NULL,
        "sortOrder" INTEGER NOT NULL,
        "deactivatedAt" TIMESTAMPTZ(3),
        "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMPTZ(3) NOT NULL
      )`);
    await client.query(`SET search_path TO "${schema}", public`);
    await run(client, schema);
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
}

test("inserts the 17 starting colours with their fixed ids and names", async () => {
  await withScratchSchema(async (client) => {
    await client.query(block("colours"));

    const { rows } = await client.query<{
      id: string;
      name: string;
      hex: string;
      sortOrder: number;
    }>(
      'SELECT "id", "name", "hex", "sortOrder" FROM "Colour" ORDER BY "sortOrder"',
    );
    expect(rows).toEqual(
      startingColours.map(({ id, name, hex, sortOrder }) => ({
        id,
        name,
        hex,
        sortOrder,
      })),
    );
  });
});

test("points every old enum value at the colour of the same name", async () => {
  await withScratchSchema(async (client) => {
    await client.query(block("colours"));
    await client.query(`
      CREATE TABLE "VariantColor" (
        "variantId" TEXT NOT NULL,
        "color" TEXT NOT NULL,
        "colourId" TEXT
      )`);
    const oldValues = Object.keys(startingColourIds) as StartingColourKey[];
    await client.query(
      `INSERT INTO "VariantColor" ("variantId", "color")
       SELECT 'variant-' || value, value FROM unnest($1::text[]) AS value`,
      [oldValues],
    );

    await client.query(block("backfill"));

    const { rows } = await client.query<{
      color: string;
      colourId: string;
    }>('SELECT "color", "colourId" FROM "VariantColor"');
    for (const { color, colourId } of rows) {
      expect({ color, colourId }).toEqual({
        color,
        colourId: startingColourIds[color as StartingColourKey],
      });
    }
    expect(rows).toHaveLength(17);
  });
});
