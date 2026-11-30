import { existsSync } from "node:fs";
import { parseTestEnv } from "../../src/lib/core/env.ts";

export function testDatabaseUrl() {
  if (existsSync(".env")) {
    process.loadEnvFile(".env");
  }
  return parseTestEnv(process.env).TEST_DATABASE_URL;
}
