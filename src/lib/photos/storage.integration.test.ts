// The real storage code against the local S3-compatible server. No mock: the
// same calls run in production (docs/DECISIONS.md, 032).
import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { parseStorageEnv } from "@/lib/core/env";
import {
  createPhotoStorage,
  getPhotoStorage,
  type StorageConfig,
} from "@/lib/photos/storage";

function config(): StorageConfig {
  const env = parseStorageEnv(process.env);
  return {
    endpoint: env.STORAGE_ENDPOINT,
    region: env.STORAGE_REGION,
    bucket: env.STORAGE_BUCKET,
    accessKeyId: env.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
  };
}

describe("photo storage", () => {
  test("uploads, reads and deletes an object", async () => {
    const storage = createPhotoStorage(config());
    const key = `tests/${randomUUID()}.webp`;
    const body = new TextEncoder().encode("photo bytes");

    await storage.put(key, body, "image/webp");
    expect(await storage.get(key)).toEqual({
      body,
      contentType: "image/webp",
    });

    await storage.delete(key);
    // The second delete is a success too, which a repeated removal needs.
    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
  });

  test("answers null for an unknown key", async () => {
    const storage = createPhotoStorage(config());

    expect(await storage.get(`tests/missing-${randomUUID()}`)).toBeNull();
  });

  test("refuses an anonymous read: the bucket is private", async () => {
    const storage = createPhotoStorage(config());
    const key = `tests/${randomUUID()}.webp`;
    await storage.put(key, new TextEncoder().encode("photo"), "image/webp");

    const response = await fetch(
      `${config().endpoint}/${config().bucket}/${key}`,
    );
    expect(response.status).toBeGreaterThanOrEqual(400);

    await storage.delete(key);
  });

  test("builds one client from the required settings", () => {
    expect(getPhotoStorage()).toBe(getPhotoStorage());
  });
});
