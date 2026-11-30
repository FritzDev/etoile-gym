// `pnpm db:check`: fail when prisma/schema.prisma differs from what the
// committed migrations produce.
//
// `prisma migrate diff --from-migrations` replays the migrations in a shadow
// database, so it needs one that exists and that it may empty. This command
// creates that database when it is missing, then runs the diff. The shadow
// database is always a sibling of the app's database: the app's own database is
// never used, because the diff would empty it.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { Client, escapeIdentifier } from "pg";
import { describeError } from "../src/lib/log.ts";
import {
  databaseName,
  MigrationCheckError,
  readDatabaseUrl,
  shadowDatabaseUrl,
} from "../src/lib/migration-check.ts";

// Variables already set, for example to reach another database, win over .env.
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

try {
  const databaseUrl = readDatabaseUrl(process.env);
  const shadowUrl = shadowDatabaseUrl(databaseUrl);
  const database = databaseName(shadowUrl);
  const client = new Client({ connectionString: databaseUrl });

  try {
    await client.connect();
    const existing = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [database],
    );
    if (existing.rowCount === 0) {
      try {
        await client.query(`CREATE DATABASE ${escapeIdentifier(database)}`);
      } catch (error) {
        // Another worktree can create it between the query and this call.
        if ((error as { code?: unknown }).code !== "42P04") {
          throw error;
        }
      }
    }
  } catch (error) {
    throw new MigrationCheckError(
      `The shadow database could not be created (${describeError(error)}). Check that PostgreSQL is running (\`pnpm db:up\`) and that DATABASE_URL in .env is correct.`,
    );
  } finally {
    await client.end().catch(() => {});
  }

  const result = spawnSync(
    "pnpm",
    [
      "exec",
      "prisma",
      "migrate",
      "diff",
      "--from-migrations",
      "prisma/migrations",
      "--to-schema",
      "prisma/schema.prisma",
      "--exit-code",
    ],
    {
      stdio: "inherit",
      env: { ...process.env, DB_CHECK_SHADOW_DATABASE_URL: shadowUrl },
    },
  );
  if (result.error) {
    throw result.error;
  }
  if (result.status === 2) {
    console.error(
      "prisma/schema.prisma differs from what the migrations produce. Add the missing migration with `pnpm db:migrate --name <name>`.",
    );
  }
  process.exitCode = result.status ?? 1;
} catch (error) {
  if (error instanceof MigrationCheckError) {
    console.error(`The migration check failed: ${error.message}`);
  } else {
    console.error(`The migration check failed: ${describeError(error)}`);
  }
  process.exitCode = 1;
}
