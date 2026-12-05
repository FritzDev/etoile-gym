import { execFileSync } from "node:child_process";
import { Client, escapeIdentifier } from "pg";
import { testDatabaseUrl } from "./test-database-url.ts";

// The database name in the URL. testDatabaseUrl() already refuses one that does
// not end in _test (src/lib/core/env.ts), which is what makes emptying it safe.
function testDatabaseName(databaseUrl: string) {
  return decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
}

// The schema Prisma migrates into: its `?schema=` parameter, `public` when the
// URL leaves it out.
function testDatabaseSchema(databaseUrl: string) {
  return new URL(databaseUrl).searchParams.get("schema") || "public";
}

// The test database is shared with every worktree: it may not exist yet, and it
// may hold tables or indexes another branch's migration left behind.
async function createDatabaseIfMissing(databaseUrl: string, database: string) {
  // CREATE DATABASE cannot run inside the database it creates.
  const url = new URL(databaseUrl);
  url.pathname = "/postgres";
  const client = new Client({ connectionString: url.href });
  await client.connect();
  try {
    const existing = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [database],
    );
    if (existing.rowCount !== 0) {
      return;
    }
    try {
      await client.query(`CREATE DATABASE ${escapeIdentifier(database)}`);
    } catch (error) {
      // Two worktrees can race between the lookup and CREATE DATABASE.
      if ((error as { code?: unknown }).code !== "42P04") {
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

// `prisma migrate deploy` reports no pending migration and keeps what another
// branch added, so empty the schema first: the exact-schema tests then compare
// this branch's migrations alone. The database is shared with every worktree,
// so this reset assumes no other run uses it at the same time.
async function resetSchema(databaseUrl: string) {
  const schema = escapeIdentifier(testDatabaseSchema(databaseUrl));
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await client.query(`CREATE SCHEMA ${schema}`);
  } finally {
    await client.end();
  }
}

// Creates the test database if needed, resets its schema, then applies the
// migrations, once per run.
export default async function setup() {
  const databaseUrl = testDatabaseUrl();
  const database = testDatabaseName(databaseUrl);
  await createDatabaseIfMissing(databaseUrl, database);
  await resetSchema(databaseUrl);
  // Through pnpm, so it also works when Vitest is not started by a pnpm script.
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "inherit",
  });
}
