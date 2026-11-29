import { execFileSync } from "node:child_process";
import { testDatabaseUrl } from "./test-database-url.ts";

// Creates the test database if needed and applies the migrations, once per run.
export default function setup() {
  // Through pnpm, so it also works when Vitest is not started by a pnpm script.
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: "inherit",
  });
}
