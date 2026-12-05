// Imported by next.config.ts and by scripts run with Node: no path aliases here.
import { z } from "zod";

const missing = (otherwise: string) => (issue: { input?: unknown }) =>
  issue.input === undefined ? "is missing" : otherwise;

const postgresUrl = z.url({
  protocol: /^postgres(ql)?$/,
  hostname: /.+/,
  error: missing("must be a postgresql:// connection URL"),
});

// A database that tests may empty: its name says so.
const disposableDatabaseUrl = (suffix: string) =>
  postgresUrl.refine(
    (value) => URL.parse(value)?.pathname.endsWith(suffix) ?? false,
    { error: `must name a database ending with ${suffix}` },
  );

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

// The public address of the app: Better Auth checks request origins against it,
// activation links start with it, and https:// makes the session cookie Secure.
const appUrl = z
  .url({
    protocol: /^https?$/,
    hostname: /.+/,
    error: missing("must be an http:// or https:// URL"),
    abort: true,
  })
  .refine(
    (value) => {
      const url = new URL(value);
      return url.protocol === "https:" || localHosts.has(url.hostname);
    },
    { error: "must use https:// except on localhost" },
  )
  .refine(
    (value) => {
      const url = new URL(value);
      return url.href === `${url.origin}/`;
    },
    { error: "must be an origin, such as https://portal.example.com" },
  )
  .transform((value) => new URL(value).origin);

const authSecret = z
  .string({ error: missing("must be text") })
  .min(32, { error: "must be at least 32 characters" });

const databaseEnvSchema = z.object({ DATABASE_URL: postgresUrl });
const appUrlEnvSchema = z.object({ BETTER_AUTH_URL: appUrl });

// Everything the app needs at run time.
const envSchema = z.object({
  ...databaseEnvSchema.shape,
  ...appUrlEnvSchema.shape,
  BETTER_AUTH_SECRET: authSecret,
});

// Production builds on Vercel only: the direct (unpooled) connection that
// migrations need (docs/DEPLOYMENT.md).
const migrationEnvSchema = z.object({ MIGRATION_DATABASE_URL: postgresUrl });

const testEnvSchema = z.object({
  TEST_DATABASE_URL: disposableDatabaseUrl("_test"),
});

const e2eEnvSchema = z.object({
  E2E_DATABASE_URL: disposableDatabaseUrl("_e2e"),
});

type Source = Record<string, string | undefined>;

// The message names the variables and never their values: logs can be public.
function parse<T>(schema: z.ZodType<T>, source: Source): T {
  const result = schema.safeParse(source);
  if (result.success) {
    return result.data;
  }
  const problems = result.error.issues.map(
    (issue) => `- ${issue.path.join(".")}: ${issue.message}`,
  );
  throw new Error(
    `Invalid environment variables (see .env.example):\n${problems.join("\n")}`,
  );
}

export function parseEnv(source: Source) {
  return parse(envSchema, source);
}

export function parseDatabaseEnv(source: Source) {
  return parse(databaseEnvSchema, source);
}

export function parseAppUrlEnv(source: Source) {
  return parse(appUrlEnvSchema, source);
}

export function parseMigrationEnv(source: Source) {
  return parse(migrationEnvSchema, source);
}

export function parseTestEnv(source: Source) {
  return parse(testEnvSchema, source);
}

export function parseE2eEnv(source: Source) {
  return parse(e2eEnvSchema, source);
}
