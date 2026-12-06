import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { ensureBucket } from "../../scripts/create-storage-buckets.ts";
import { resetSchema } from "../../src/lib/core/database-reset.ts";
import {
  parseStorageEnv,
  parseTestStorageEnv,
} from "../../src/lib/core/env.ts";
import {
  createDatabaseIfMissing,
  databaseName,
} from "../../src/lib/migration-check.ts";
import { testDatabaseUrl } from "./test-database-url.ts";

// The schema Prisma migrates into: its `?schema=` parameter, `public` when the
// URL leaves it out.
function testDatabaseSchema(databaseUrl: string) {
  return new URL(databaseUrl).searchParams.get("schema") || "public";
}

// Creates the test database if needed, resets its schema, then applies the
// migrations, once per run. The database is shared with every worktree, so the
// reset assumes no other run uses it at the same time.
export default async function setup() {
  const databaseUrl = testDatabaseUrl();

  // CREATE DATABASE cannot run inside the database it creates.
  const url = new URL(databaseUrl);
  url.pathname = "/postgres";
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  try {
    await createDatabaseIfMissing(admin, databaseName(databaseUrl));
  } finally {
    await admin.end();
  }

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await resetSchema(client, testDatabaseSchema(databaseUrl));
  } finally {
    await client.end();
  }

  // Through pnpm, so it also works when Vitest is not started by a pnpm script.
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "inherit",
  });

  // The test bucket is created automatically, so a fresh computer needs no
  // manual storage step before the tests.
  const storage = parseStorageEnv(process.env);
  const { TEST_STORAGE_BUCKET } = parseTestStorageEnv(process.env);
  await ensureBucket(
    {
      endpoint: storage.STORAGE_ENDPOINT,
      region: storage.STORAGE_REGION,
      bucket: storage.STORAGE_BUCKET,
      accessKeyId: storage.STORAGE_ACCESS_KEY_ID,
      secretAccessKey: storage.STORAGE_SECRET_ACCESS_KEY,
    },
    TEST_STORAGE_BUCKET,
  );
}
