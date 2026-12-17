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

// The S3 API settings. Their names do not name a provider, so another S3 host
// needs only new values (docs/DECISIONS.md, 032). None starts with a prefix the
// host reserves (AWS_, VERCEL_) or uses for the browser (NEXT_PUBLIC_).
const storageEndpoint = z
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
      return url.href === `${url.origin}/` && !url.username && !url.password;
    },
    { error: "must be an origin, such as https://storage.example.com" },
  )
  .transform((value) => new URL(value).origin);

// S3 bucket naming: lowercase letters, digits, dots and hyphens, 3 to 63
// characters, not starting or ending with a dot or a hyphen.
const storageBucket = z
  .string({ error: missing("must be a bucket name") })
  .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, {
    error: "must be a valid S3 bucket name",
  });

const storageEnvSchema = z.object({
  STORAGE_ENDPOINT: storageEndpoint,
  STORAGE_REGION: z
    .string({ error: missing("must be a region") })
    .regex(/^[a-z0-9-]+$/, { error: "must be an S3 region" }),
  STORAGE_BUCKET: storageBucket,
  STORAGE_ACCESS_KEY_ID: z
    .string({ error: missing("must be an access key id") })
    .min(1, { error: "must be an access key id" }),
  STORAGE_SECRET_ACCESS_KEY: z
    .string({ error: missing("must be a secret access key") })
    .min(1, { error: "must be a secret access key" }),
});

// Tests use their own bucket, never the development one (docs/DECISIONS.md,
// 032). The setup gives its name to STORAGE_BUCKET for the run.
const testStorageEnvSchema = z.object({ TEST_STORAGE_BUCKET: storageBucket });

// Error reporting to Sentry (docs/DECISIONS.md, 073). Optional: absent in
// development, tests, CI and the e2e build, and then nothing is sent. A DSN
// is not a secret — the browser needs it too — so it is a NEXT_PUBLIC_
// variable, the only one the app uses. Unlike the storage names (032), the
// name says the provider: a DSN is Sentry's shape, not a standard another
// provider would read.
const errorReportDsn = z
  .url({
    protocol: /^https$/,
    hostname: /.+/,
    error: missing("must be an https:// Sentry DSN"),
    abort: true,
  })
  .refine((value) => /^\/\d+$/.test(new URL(value).pathname), {
    error: "must be an https:// Sentry DSN",
  });

const errorReportEnvSchema = z.object({
  // An empty value counts as absent: `.env.example` leaves it empty, and
  // the e2e build passes an empty one so the app it serves can never report.
  NEXT_PUBLIC_SENTRY_DSN: z.preprocess(
    (value) => (value === "" ? undefined : value),
    errorReportDsn.optional(),
  ),
});

// Everything the app needs at run time.
const envSchema = z.object({
  ...databaseEnvSchema.shape,
  ...appUrlEnvSchema.shape,
  BETTER_AUTH_SECRET: authSecret,
  ...storageEnvSchema.shape,
  ...errorReportEnvSchema.shape,
});

// Production builds on Vercel only: the direct (unpooled) connection that
// migrations need (docs/DEPLOYMENT.md).
const migrationEnvSchema = z.object({ MIGRATION_DATABASE_URL: postgresUrl });

const testEnvSchema = z.object({
  TEST_DATABASE_URL: disposableDatabaseUrl("_test"),
});

const e2eEnvSchema = z.object({
  E2E_DATABASE_URL: disposableDatabaseUrl("_e2e"),
  // The end-to-end server's port. Its own default keeps `pnpm dev`'s 3000
  // free; a worktree sets its own, beside another suite on the machine.
  E2E_PORT: z.coerce
    .number({ error: missing("must be a port number") })
    .int({ error: "must be a port number" })
    .min(1, { error: "must be a port number" })
    .max(65_535, { error: "must be a port number" })
    .default(3100),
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

export function parseStorageEnv(source: Source) {
  return parse(storageEnvSchema, source);
}

export function parseTestEnv(source: Source) {
  return parse(testEnvSchema, source);
}

export function parseTestStorageEnv(source: Source) {
  return parse(testStorageEnvSchema, source);
}

export function parseErrorReportEnv(source: Source) {
  const { NEXT_PUBLIC_SENTRY_DSN: dsn } = parse(errorReportEnvSchema, source);
  return { dsn };
}

export function parseE2eEnv(source: Source) {
  return parse(e2eEnvSchema, source);
}
