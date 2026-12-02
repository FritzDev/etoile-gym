// The variant-sizes migration drops the old catalogue rows and the
// reservations that held them (docs/DECISIONS.md, 035). The test databases are
// migrated while empty, so this runs the migration's own reset SQL between its
// markers against a scratch schema whose foreign keys match the real ones:
// nothing else proves the deletes run in an order PostgreSQL accepts.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { expect, test } from "vitest";

const migration = readFileSync(
  new URL(
    "../../../prisma/migrations/20261202090000_variant_sizes/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

function resetSql() {
  const start = "-- --- reset:start";
  const end = "-- --- reset:end";
  const from = migration.indexOf(start);
  const to = migration.indexOf(end);
  if (from < 0 || to < from) {
    throw new Error("The migration's reset markers are missing.");
  }
  return migration.slice(from + start.length, to).trim();
}

test("deletes lines and reservations before the variants they point at", async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const schema = `variant_sizes_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    // The shapes the reset reads, with the real tables' foreign keys: a line
    // points at a reservation and a variant, and a colour at a variant.
    await client.query(`
      CREATE TABLE "${schema}"."CostumeModel" (
        "id" TEXT PRIMARY KEY
      );
      CREATE TABLE "${schema}"."Variant" (
        "id" TEXT PRIMARY KEY,
        "costumeModelId" TEXT NOT NULL
          REFERENCES "${schema}"."CostumeModel" ("id")
      );
      CREATE TABLE "${schema}"."VariantColor" (
        "variantId" TEXT NOT NULL REFERENCES "${schema}"."Variant" ("id"),
        "color" TEXT NOT NULL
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
      INSERT INTO "${schema}"."Variant" ("id", "costumeModelId")
        VALUES ('variant', 'model');
      INSERT INTO "${schema}"."VariantColor" ("variantId", "color")
        VALUES ('variant', 'RED');
      INSERT INTO "${schema}"."Reservation" ("id") VALUES ('reservation');
      INSERT INTO "${schema}"."ReservationLine" ("id", "reservationId", "variantId")
        VALUES ('line', 'reservation', 'variant')`);

    await client.query(`SET search_path TO "${schema}", public`);
    await client.query(resetSql());

    for (const table of [
      "ReservationLine",
      "Reservation",
      "VariantColor",
      "Variant",
    ]) {
      const { rows } = await client.query<{ count: string }>(
        `SELECT count(*) AS "count" FROM "${schema}"."${table}"`,
      );
      expect({ table, count: rows[0]?.count }).toEqual({ table, count: "0" });
    }
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
