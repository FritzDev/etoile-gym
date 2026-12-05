// The test databases are shared with every worktree, so a run drops their
// schema before migrating. This proves everything another branch left in that
// schema goes — a table, an index and a _prisma_migrations row — and that a
// neighbouring schema keeps its tables.
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, test } from "vitest";
import { resetSchema } from "@/lib/core/database-reset";

async function state(client: Client, schema: string) {
  const { rows } = await client.query<{
    present: boolean;
    tables: number;
    indexes: number;
  }>(
    `SELECT
       EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = $1) AS present,
       (SELECT count(*)::int FROM pg_tables WHERE schemaname = $1) AS tables,
       (SELECT count(*)::int FROM pg_indexes WHERE schemaname = $1) AS indexes`,
    [schema],
  );
  return rows[0];
}

test("drops everything another branch left in the schema", async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const target = `reset_${randomUUID().replaceAll("-", "")}`;
  const neighbour = `${target}_kept`;
  try {
    await client.query(`CREATE SCHEMA "${target}"`);
    await client.query(`CREATE SCHEMA "${neighbour}"`);
    // What an older migration of another branch leaves behind.
    await client.query(
      `CREATE TABLE "${target}"."Stray" ("id" TEXT PRIMARY KEY)`,
    );
    await client.query(
      `CREATE INDEX "Stray_id_idx" ON "${target}"."Stray" ("id")`,
    );
    await client.query(`
      CREATE TABLE "${target}"."_prisma_migrations" (
        "id" TEXT PRIMARY KEY,
        "migration_name" TEXT NOT NULL)`);
    await client.query(
      `INSERT INTO "${target}"."_prisma_migrations" ("id", "migration_name")
       VALUES ('fake', '20990101000000_from_another_branch')`,
    );
    // A schema the reset must not touch.
    await client.query(`CREATE TABLE "${neighbour}"."Kept" ("id" TEXT)`);

    await resetSchema(client, target);

    // The schema exists again, empty: no table, no index, no migration row.
    expect(await state(client, target)).toEqual({
      present: true,
      tables: 0,
      indexes: 0,
    });
    // The neighbour schema survived the CASCADE.
    expect(await state(client, neighbour)).toEqual({
      present: true,
      tables: 1,
      indexes: 0,
    });
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS "${target}" CASCADE`);
    await client.query(`DROP SCHEMA IF EXISTS "${neighbour}" CASCADE`);
    await client.end();
  }
});
