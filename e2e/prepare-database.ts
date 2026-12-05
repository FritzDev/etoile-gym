// Run before the end-to-end server starts: creates the E2E database if needed,
// resets its schema, applies the migrations and empties it. Only a database
// ending in _e2e.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { Client, escapeIdentifier } from "pg";
import { parseE2eEnv } from "../src/lib/core/env.ts";
import { createDatabaseIfMissing } from "../src/lib/migration-check.ts";
import { emptyDatabase } from "../tests/support/empty-database.ts";
import { createClient } from "./support/database.ts";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}
// parseE2eEnv() refuses a database whose name does not end in _e2e: that is
// what makes emptying it safe.
const { E2E_DATABASE_URL } = parseE2eEnv(process.env);

// The database name after the server, decoded: "etoile%5Fgym_e2e" is
// "etoile_gym_e2e".
function databaseName(databaseUrl: string) {
  return decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
}

// The schema Prisma migrates into: its `?schema=` parameter, `public` when the
// URL leaves it out.
function databaseSchema(databaseUrl: string) {
  return new URL(databaseUrl).searchParams.get("schema") || "public";
}

// The e2e database is shared with every worktree: it may not exist yet, and it
// may hold tables or indexes another branch's migration left behind.
async function ensureDatabase(databaseUrl: string) {
  // CREATE DATABASE cannot run inside the database it creates.
  const url = new URL(databaseUrl);
  url.pathname = "/postgres";
  const client = new Client({ connectionString: url.href });
  await client.connect();
  try {
    await createDatabaseIfMissing(client, databaseName(databaseUrl));
  } finally {
    await client.end();
  }
}

// `prisma migrate deploy` reports no pending migration and keeps what another
// branch added, so empty the schema first: the run then applies this branch's
// migrations alone.
async function resetSchema(databaseUrl: string) {
  const schema = escapeIdentifier(databaseSchema(databaseUrl));
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await client.query(`CREATE SCHEMA ${schema}`);
  } finally {
    await client.end();
  }
}

await ensureDatabase(E2E_DATABASE_URL);
await resetSchema(E2E_DATABASE_URL);

execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
  env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
  stdio: "inherit",
});

const client = createClient(E2E_DATABASE_URL);
await emptyDatabase(client);
await client.$disconnect();
