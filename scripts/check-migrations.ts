// `pnpm db:check`: fail when prisma/schema.prisma differs from what the
// committed migrations produce.
//
// `prisma migrate diff --from-migrations` replays the migrations in a shadow
// database, so it needs one that exists and that it may empty. This command
// creates that database when it is missing, then runs the diff. The app's own
// database is never used: the diff would empty it.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { Client, escapeIdentifier } from "pg";
import { parseDatabaseEnv } from "../src/lib/env.ts";
import { describeError } from "../src/lib/log.ts";

// Variables already set, for example to reach another database, win over .env.
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

// A sibling of the app's database: "etoile_gym" becomes "etoile_gym_shadow".
// Prisma reads the same variable from prisma7.config.ts.
function shadowDatabaseUrl(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const name = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!name) {
    throw new Error("DATABASE_URL must name a database");
  }
  url.pathname = `/${encodeURIComponent(`${name}_shadow`)}`;
  return url.href;
}

try {
  const { DATABASE_URL } = parseDatabaseEnv(process.env);
  const shadowUrl =
    process.env.SHADOW_DATABASE_URL ?? shadowDatabaseUrl(DATABASE_URL);
  // The database name comes from the driver that will connect, like
  // describeDatabase in src/lib/admin-cli.ts.
  const shadow = new Client({ connectionString: shadowUrl });
  const database = shadow.database;
  if (!database) {
    throw new Error("SHADOW_DATABASE_URL must name a database");
  }
  const client = new Client({ connectionString: DATABASE_URL });
  if (
    client.host === shadow.host &&
    client.port === shadow.port &&
    client.database === database
  ) {
    throw new Error("SHADOW_DATABASE_URL must name another database");
  }

  await client.connect();
  try {
    const existing = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [database],
    );
    if (existing.rowCount === 0) {
      await client.query(`CREATE DATABASE ${escapeIdentifier(database)}`);
    }
  } finally {
    await client.end();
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
      env: { ...process.env, SHADOW_DATABASE_URL: shadowUrl },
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
  console.error(`The migration check failed: ${describeError(error)}`);
  process.exitCode = 1;
}
