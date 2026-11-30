import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// `pnpm db:check` passes the shadow database to the Prisma process it starts.
// Read before .env, so a value there cannot silently change which database
// `prisma migrate dev` empties: that command keeps Prisma's own shadow database.
const shadowDatabaseUrl = process.env.DB_CHECK_SHADOW_DATABASE_URL;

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
    // Set only by `pnpm db:check` (see above), for the diff it runs.
    shadowDatabaseUrl,
  },
});
