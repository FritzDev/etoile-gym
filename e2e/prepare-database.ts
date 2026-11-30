// Run before the end-to-end server starts: creates the E2E database if needed,
// applies the migrations and empties it. Only a database ending in _e2e.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { parseE2eEnv } from "../src/lib/core/env.ts";
import { emptyDatabase } from "../tests/support/empty-database.ts";
import { createClient } from "./support/database.ts";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}
const { E2E_DATABASE_URL } = parseE2eEnv(process.env);

execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
  env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
  stdio: "inherit",
});

const client = createClient(E2E_DATABASE_URL);
await emptyDatabase(client);
await client.$disconnect();
