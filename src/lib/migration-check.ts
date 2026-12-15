// The logic behind `pnpm db:check`. It lives here, not in scripts/, so tests
// and the coverage threshold see it.
import { escapeIdentifier } from "pg";
import { parseDatabaseEnv } from "./core/env.ts";

// A problem the user can fix, whose message is safe to print: it names
// variables and databases, never a connection string.
export class MigrationCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationCheckError";
  }
}

export function readDatabaseUrl(env: Record<string, string | undefined>) {
  try {
    return parseDatabaseEnv(env).DATABASE_URL;
  } catch (error) {
    // parseDatabaseEnv always throws an Error whose message names variables,
    // never their values.
    throw new MigrationCheckError((error as Error).message);
  }
}

// The database name after the server, decoded: "etoile%5Fgym" is "etoile_gym".
export function databaseName(databaseUrl: string) {
  const name = decodeURIComponent(
    new URL(databaseUrl).pathname.replace(/^\//, ""),
  );
  if (!name) {
    throw new MigrationCheckError("DATABASE_URL must name a database");
  }
  return name;
}

type Queryable = {
  query: (
    text: string,
    values?: unknown[],
  ) => Promise<{ rowCount: number | null }>;
};

// Creates the shadow database unless it already exists. Two worktrees can race
// between the lookup and CREATE DATABASE, so the other run's "already exists"
// error (SQLSTATE 42P04) means success.
export async function createDatabaseIfMissing(
  client: Queryable,
  database: string,
) {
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
    if ((error as { code?: unknown }).code !== "42P04") {
      throw error;
    }
  }
}

// A sibling of the app's database: "etoile_gym" becomes "etoile_gym_shadow".
// Prisma empties the shadow database on every run, so it must never be the app
// database. Deriving the name instead of accepting a URL makes that true by
// construction: only the name changes, and appending "_shadow" always gives
// another name.
export function shadowDatabaseUrl(databaseUrl: string) {
  const url = new URL(databaseUrl);
  url.pathname = `/${encodeURIComponent(`${databaseName(databaseUrl)}_shadow`)}`;
  return url.href;
}

// Compares the deployed test database with prisma/schema.prisma. Prisma exits 0
// when they match, 2 when they differ, and 1 when the comparison itself failed.
export const schemaDiffArgs = [
  "exec",
  "prisma",
  "migrate",
  "diff",
  "--from-config-datasource",
  "--to-schema",
  "prisma/schema.prisma",
  "--exit-code",
] as const;

export type SchemaDiffResult = {
  status: number | null;
  error?: Error;
};

// Stops the integration run before any test when the test database does not
// hold the tables of the Prisma schema, or when the comparison could not run.
// The message names the database, never the connection string.
export function assertSchemaMatches(
  database: string,
  result: SchemaDiffResult,
) {
  if (result.error) {
    throw new MigrationCheckError(
      `The schema of the test database "${database}" could not be compared with prisma/schema.prisma (${result.error.message}). Fix that before running the tests.`,
    );
  }
  if (result.status === 0) {
    return;
  }
  if (result.status !== 2) {
    throw new MigrationCheckError(
      `The schema comparison of the test database "${database}" failed with exit code ${result.status ?? "unknown"}. Fix that before running the tests.`,
    );
  }
  throw new MigrationCheckError(
    `The test database "${database}" still does not match prisma/schema.prisma after applying the migrations: prisma/schema.prisma has a change without a matching migration, or a migration does not match the schema. Run \`pnpm db:check\` and add the missing migration.`,
  );
}
