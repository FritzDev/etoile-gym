// The teams migration also gives a team to the reservations already stored
// (docs/DECISIONS.md, 034). That backfill is the only code of the PR that
// rewrites existing data, and the test databases are migrated while empty, so
// this runs the migration's own SQL — between its markers — against a scratch
// schema built from the real tables. Nothing else proves the cleaning and the
// join agree.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { expect, test } from "vitest";

const migration = readFileSync(
  new URL(
    "../../../prisma/migrations/20261201230427_teams/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

function backfillSql() {
  const start = "-- --- backfill:start";
  const end = "-- --- backfill:end";
  const from = migration.indexOf(start);
  const to = migration.indexOf(end);
  if (from < 0 || to < from) {
    throw new Error("The migration's backfill markers are missing.");
  }
  return migration.slice(from + start.length, to).trim();
}

// The names already stored the developers' databases may hold: another case,
// another accent, a decomposed accent, a name that is only a space, a name the
// product now cuts, a no-break space and a zero-width character.
const names = [
  "Poussines",
  "POUSSINES",
  "Poussînes",
  "Poussine\u0301s",
  " ",
  "a".repeat(150),
  "Po\u00A0ussines",
  "Po\u200Bussines",
];

test("gives every stored reservation a team the check accepts", async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const schema = `backfill_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    // LIKE INCLUDING ALL copies the real NOT NULLs, the name check and the
    // unique index on the normalized key.
    await client.query(
      `CREATE TABLE "${schema}"."Team" (LIKE public."Team" INCLUDING ALL)`,
    );
    // The reservation only needs what the backfill reads and writes.
    await client.query(`
      CREATE TABLE "${schema}"."Reservation" (
        "id" TEXT PRIMARY KEY,
        "teamName" TEXT NOT NULL,
        "teamId" TEXT)`);
    for (const [index, teamName] of names.entries()) {
      await client.query(
        `INSERT INTO "${schema}"."Reservation" ("id", "teamName")
         VALUES ($1, $2)`,
        [`r${index}`, teamName],
      );
    }

    await client.query(`SET search_path TO "${schema}", public`);
    await client.query(backfillSql());

    const reservations = await client.query<{
      id: string;
      teamId: string | null;
    }>(`SELECT "id", "teamId" FROM "${schema}"."Reservation"`);
    const teamOf = new Map(
      reservations.rows.map(({ id, teamId }) => [id, teamId]),
    );

    // Every reservation got one: the NOT NULL after the backfill cannot abort.
    expect([...teamOf.values()]).not.toContain(null);
    // One spelling per normalized name, whatever the stored case or composition.
    for (const id of ["r1", "r2", "r3", "r7"]) {
      expect(teamOf.get(id)).toBe(teamOf.get("r0"));
    }
    // A blank name, the 150-character name and the no-break space differ.
    expect(new Set(teamOf.values()).size).toBe(4);

    const teams = await client.query<{ name: string }>(
      `SELECT "name" FROM "${schema}"."Team"`,
    );
    const teamNames = teams.rows.map(({ name }) => name);
    expect(teamNames).toContain("Équipe sans nom");
    expect(teamNames).toContain("a".repeat(100));
    expect(teamNames).toContain("Po ussines");
    // The check and the unique index accepted every name: count what the
    // index compares, so a duplicate spelling would show here.
    expect(teamNames).toHaveLength(new Set(teamNames).size);
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
});
