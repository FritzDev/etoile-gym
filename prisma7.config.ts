import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma does not read .env itself. Variables already set (CI, tests) win.
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Not validated here: `prisma generate` must work without a database.
    url: process.env.DATABASE_URL,
  },
});
