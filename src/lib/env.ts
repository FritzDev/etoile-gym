// Imported by next.config.ts: no path aliases here.
import { z } from "zod";

const postgresUrl = z.url({
  protocol: /^postgres(ql)?$/,
  hostname: /.+/,
  error: (issue) =>
    issue.input === undefined
      ? "is missing"
      : "must be a postgresql:// connection URL",
});

const envSchema = z.object({
  DATABASE_URL: postgresUrl,
});

const testEnvSchema = z.object({
  // Integration tests change data, so they only accept a database made for tests.
  TEST_DATABASE_URL: postgresUrl.refine(
    (value) => URL.parse(value)?.pathname.endsWith("_test") ?? false,
    { error: "must name a database ending with _test" },
  ),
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

export function parseTestEnv(source: Source) {
  return parse(testEnvSchema, source);
}
