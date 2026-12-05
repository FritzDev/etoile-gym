import { execFileSync } from "node:child_process";
import { Client, escapeIdentifier } from "pg";
import { testDatabaseUrl } from "./test-database-url.ts";

// The database name in the URL. Tests and this setup empty it, so it must say
// it is made for them.
function testDatabaseName(databaseUrl: string) {
  const name = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  if (!name.endsWith("_test")) {
    throw new Error("The integration test database name must end with _test.");
  }
  return name;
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
// this branch's migrations alone.
async function resetSchema(databaseUrl: string) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("CREATE SCHEMA public");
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
