// Run before the end-to-end server starts: creates the E2E database if needed,
// drops and recreates the `public` schema, applies the migrations and empties
// it. Only a database ending in _e2e.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { Client } from "pg";
import { resetSchema } from "../src/lib/core/database-reset.ts";
import { parseE2eEnv } from "../src/lib/core/env.ts";
import {
  createDatabaseIfMissing,
  databaseName,
} from "../src/lib/migration-check.ts";
import { emptyDatabase } from "../tests/support/empty-database.ts";
import { createClient } from "./support/database.ts";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}
// parseE2eEnv() refuses a database whose name does not end in _e2e: that is
// what makes dropping its schema safe.
const { E2E_DATABASE_URL } = parseE2eEnv(process.env);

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

await ensureDatabase(E2E_DATABASE_URL);

// Always `public`: the Prisma client connects without a schema option and the
// migrations hard-code `public`, so another schema would leave the drift there.
const client = new Client({ connectionString: E2E_DATABASE_URL });
await client.connect();
try {
  await resetSchema(client, "public");
} finally {
  await client.end();
}

execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
  env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
  stdio: "inherit",
});

const prisma = createClient(E2E_DATABASE_URL);
await emptyDatabase(prisma);
await prisma.$disconnect();
