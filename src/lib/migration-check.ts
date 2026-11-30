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
