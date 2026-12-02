// The model-colours migration keeps every colour a model's variants carried,
// then removes the COLOR variants, their lines and the reservations left empty
// (docs/DECISIONS.md, 045). The test databases are migrated while empty, so
// this runs the migration's own marked SQL against a scratch schema whose
// foreign keys match the real ones.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { expect, test } from "vitest";

const migration = readFileSync(
  new URL(
    "../../../prisma/migrations/20261202150000_model_colours/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

function marked(start: string, end: string) {
  const from = migration.indexOf(start);
  const to = migration.indexOf(end);
  if (from < 0 || to < from) {
    throw new Error(`The migration's ${start} markers are missing.`);
  }
  return migration.slice(from + start.length, to).trim();
}

test("keeps the models' colours, then removes the COLOR variants and what they held", async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const schema = `model_colours_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`
      CREATE TABLE "${schema}"."CostumeModel" (
        "id" TEXT PRIMARY KEY
      );
      CREATE TABLE "${schema}"."Colour" (
        "id" TEXT PRIMARY KEY
      );
      CREATE TABLE "${schema}"."Variant" (
        "id" TEXT PRIMARY KEY,
        "costumeModelId" TEXT NOT NULL
          REFERENCES "${schema}"."CostumeModel" ("id"),
        "sizeType" TEXT NOT NULL
      );
      CREATE TABLE "${schema}"."VariantColor" (
        "variantId" TEXT NOT NULL
          REFERENCES "${schema}"."Variant" ("id") ON DELETE CASCADE,
        "colourId" TEXT NOT NULL REFERENCES "${schema}"."Colour" ("id")
      );
      CREATE TABLE "${schema}"."CostumeModelColour" (
        "costumeModelId" TEXT NOT NULL
          REFERENCES "${schema}"."CostumeModel" ("id"),
        "colourId" TEXT NOT NULL REFERENCES "${schema}"."Colour" ("id"),
        PRIMARY KEY ("costumeModelId", "colourId")
      );
      CREATE TABLE "${schema}"."Reservation" (
        "id" TEXT PRIMARY KEY
      );
      CREATE TABLE "${schema}"."ReservationLine" (
        "id" TEXT PRIMARY KEY,
        "reservationId" TEXT NOT NULL
          REFERENCES "${schema}"."Reservation" ("id"),
        "variantId" TEXT NOT NULL REFERENCES "${schema}"."Variant" ("id")
      )`);
    await client.query(`
      INSERT INTO "${schema}"."CostumeModel" ("id") VALUES ('model');
      INSERT INTO "${schema}"."Colour" ("id") VALUES ('red'), ('blue');
      INSERT INTO "${schema}"."Variant" ("id", "costumeModelId", "sizeType")
        VALUES ('age', 'model', 'AGE'), ('colour', 'model', 'COLOR');
      INSERT INTO "${schema}"."VariantColor" ("variantId", "colourId")
        VALUES ('age', 'red'), ('colour', 'blue');
      INSERT INTO "${schema}"."Reservation" ("id")
        VALUES ('only-colour'), ('mixed');
      INSERT INTO "${schema}"."ReservationLine"
        ("id", "reservationId", "variantId")
        VALUES ('line-1', 'only-colour', 'colour'),
               ('line-2', 'mixed', 'colour'),
               ('line-3', 'mixed', 'age')`);

    await client.query(`SET search_path TO "${schema}", public`);
    await client.query(marked("-- --- backfill:start", "-- --- backfill:end"));
    await client.query(marked("-- --- reset:start", "-- --- reset:end"));

    const colours = await client.query<{
      costumeModelId: string;
      colourId: string;
    }>(
      `SELECT "costumeModelId", "colourId"
       FROM "${schema}"."CostumeModelColour" ORDER BY "colourId"`,
    );
    expect(colours.rows).toEqual([
      { costumeModelId: "model", colourId: "blue" },
      { costumeModelId: "model", colourId: "red" },
    ]);

    const variants = await client.query<{ id: string }>(
      `SELECT "id" FROM "${schema}"."Variant" ORDER BY "id"`,
    );
    expect(variants.rows).toEqual([{ id: "age" }]);

    const reservations = await client.query<{ id: string }>(
      `SELECT "id" FROM "${schema}"."Reservation" ORDER BY "id"`,
    );
    // The reservation that held only a colour line is gone; the one that kept
    // its size line stays.
    expect(reservations.rows).toEqual([{ id: "mixed" }]);

    const lines = await client.query<{ id: string }>(
      `SELECT "id" FROM "${schema}"."ReservationLine" ORDER BY "id"`,
    );
    expect(lines.rows).toEqual([{ id: "line-3" }]);
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
