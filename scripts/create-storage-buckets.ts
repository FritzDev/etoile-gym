// Creates the local S3 buckets. Development and tests use separate buckets
// (docs/DECISIONS.md, 032). Run by `pnpm storage:up`, and automatically by the
// integration and end-to-end test setup; tests import ensureBucket below.

import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  CreateBucketCommand,
  HeadBucketCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { parseStorageEnv, parseTestStorageEnv } from "../src/lib/core/env.ts";
import type { StorageConfig } from "../src/lib/photos/storage.ts";

// Variables already set win over .env, as in every other script.
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

function statusOf(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "$metadata" in error &&
    typeof error.$metadata === "object" &&
    error.$metadata !== null &&
    "httpStatusCode" in error.$metadata
  ) {
    return error.$metadata.httpStatusCode;
  }
  return undefined;
}

function client(config: StorageConfig) {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

// Idempotent: a bucket that exists is left alone, so a second run changes
// nothing.
export async function ensureBucket(config: StorageConfig, bucket: string) {
  const s3 = client(config);
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    return;
  } catch (error) {
    if (statusOf(error) !== 404) {
      throw error;
    }
  }
  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  } catch (error) {
    // Another run created it between the HEAD and the CREATE.
    if (statusOf(error) !== 409) {
      throw error;
    }
  }
}

async function main() {
  if (process.env.VERCEL_ENV || process.env.NODE_ENV === "production") {
    throw new Error(
      "create-storage-buckets runs on a development computer only.",
    );
  }
  const storage = parseStorageEnv(process.env);
  const { TEST_STORAGE_BUCKET } = parseTestStorageEnv(process.env);
  const config: StorageConfig = {
    endpoint: storage.STORAGE_ENDPOINT,
    region: storage.STORAGE_REGION,
    bucket: storage.STORAGE_BUCKET,
    accessKeyId: storage.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: storage.STORAGE_SECRET_ACCESS_KEY,
  };
  await ensureBucket(config, storage.STORAGE_BUCKET);
  await ensureBucket(config, TEST_STORAGE_BUCKET);
  console.log("Storage buckets ready.");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}
