// The logic behind `scripts/vercel-build.ts`, Vercel's build command
// (docs/DEPLOYMENT.md). It lives here, not in scripts/, so tests and the
// coverage threshold see it. Loaded by Node: relative imports, with extension.
import { parseDatabaseEnv, parseMigrationEnv } from "./env.ts";

// A problem whose message is safe to print in a build log: it names
// variables, never their values.
export class DeploymentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeploymentError";
  }
}

export type DeploymentPlan =
  | { migrate: false; environment: string }
  | { migrate: true; migrationDatabaseUrl: string };

type Source = Record<string, string | undefined>;

function parseOrExplain<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    // The env parsers throw messages that name variables, never values.
    throw new DeploymentError((error as Error).message);
  }
}

// Two connection strings reach the same place when the server, port, database
// and user match, whatever their options or password say. Neon's pooled and
// direct strings differ by their host, so this catches one string pasted
// twice; swapped strings cannot be told apart without naming Neon.
function sameConnection(a: string, b: string) {
  const key = (value: string) => {
    const url = new URL(value);
    return [
      url.hostname.toLowerCase(),
      url.port || "5432",
      decodeURIComponent(url.pathname),
      decodeURIComponent(url.username),
    ].join("\n");
  };
  return key(a) === key(b);
}

// Decides, before anything is built, whether this build applies migrations.
// Only production builds do, over the direct connection. Every other build
// leaves the database alone, and the env check of next.config.ts stops it
// when it has no database of its own.
export function deploymentPlan(env: Source): DeploymentPlan {
  const environment = env.VERCEL_ENV;
  if (!environment) {
    throw new DeploymentError(
      "VERCEL_ENV is missing: this command runs on Vercel only, with the system environment variables exposed (docs/DEPLOYMENT.md).",
    );
  }
  if (environment !== "production") {
    return { migrate: false, environment };
  }
  const { DATABASE_URL } = parseOrExplain(() => parseDatabaseEnv(env));
  const { MIGRATION_DATABASE_URL } = parseOrExplain(() =>
    parseMigrationEnv(env),
  );
  if (sameConnection(MIGRATION_DATABASE_URL, DATABASE_URL)) {
    throw new DeploymentError(
      "MIGRATION_DATABASE_URL must be the direct connection and DATABASE_URL the pooled one: they reach the same server, port, database and user.",
    );
  }
  return { migrate: true, migrationDatabaseUrl: MIGRATION_DATABASE_URL };
}
