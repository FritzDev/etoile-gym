import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { db } from "@/lib/core/db";
import { parseStorageEnv } from "@/lib/core/env";
import type { PreparedPhoto } from "@/lib/photos/images";
import { storageKey } from "@/lib/photos/photo-url";
import { removeModelPhoto, saveModelPhoto } from "@/lib/photos/photos";
import {
  createPhotoStorage,
  type PhotoStorage,
  type StorageConfig,
} from "@/lib/photos/storage";
import { createArticleModel } from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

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

const photo: PreparedPhoto = {
  full: new TextEncoder().encode("full photo"),
  thumbnail: new TextEncoder().encode("thumbnail"),
};

async function both(storage: PhotoStorage, key: string) {
  return Promise.all([
    storage.get(storageKey(key, "thumb")),
    storage.get(storageKey(key, "full")),
  ]);
}

beforeEach(async () => {
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

describe("model photos", () => {
  test("stores both sizes, and a replacement removes the old ones", async () => {
    const storage = createPhotoStorage(config());
    const model = await createArticleModel(db);

    const first = await saveModelPhoto(db, storage, {
      articleModelId: model.id,
      photo,
    });
    expect(first.status).toBe("updated");
    if (first.status !== "updated") {
      return;
    }
    const firstKeys = await both(storage, first.photoKey);
    expect(firstKeys.map((object) => object !== null)).toEqual([true, true]);
    expect(
      await db.articleModel.findUniqueOrThrow({ where: { id: model.id } }),
    ).toMatchObject({ photoKey: first.photoKey });
    expect(
      firstKeys.every((object) => object?.contentType === "image/webp"),
    ).toBe(true);

    const second = await saveModelPhoto(db, storage, {
      articleModelId: model.id,
      photo,
    });
    if (second.status !== "updated") {
      throw new Error(second.status);
    }
    // Each upload gets a new key, so the browser can cache it forever.
    expect(second.photoKey).not.toBe(first.photoKey);
    expect(await both(storage, first.photoKey)).toEqual([null, null]);
    expect(
      (await both(storage, second.photoKey)).map((object) => object !== null),
    ).toEqual([true, true]);
    expect(
      await db.articleModel.findUniqueOrThrow({ where: { id: model.id } }),
    ).toMatchObject({ photoKey: second.photoKey });
  });

  test("removes both sizes and the row's key", async () => {
    const storage = createPhotoStorage(config());
    const model = await createArticleModel(db);
    const saved = await saveModelPhoto(db, storage, {
      articleModelId: model.id,
      photo,
    });
    if (saved.status !== "updated") {
      throw new Error(saved.status);
    }

    expect(await removeModelPhoto(db, storage, model.id)).toEqual({
      status: "removed",
    });
    expect(await both(storage, saved.photoKey)).toEqual([null, null]);
    expect(
      await db.articleModel.findUniqueOrThrow({ where: { id: model.id } }),
    ).toMatchObject({ photoKey: null });
    expect(await removeModelPhoto(db, storage, model.id)).toEqual({
      status: "no-photo",
    });
  });

  test("reports an unknown model and leaves no object behind", async () => {
    const storage = createPhotoStorage(config());

    expect(
      await saveModelPhoto(db, storage, {
        articleModelId: randomUUID(),
        photo,
      }),
    ).toEqual({ status: "not-found" });
    expect(await removeModelPhoto(db, storage, randomUUID())).toEqual({
      status: "not-found",
    });
  });

  test("keeps the new photo when the old one cannot be deleted", async () => {
    const real = createPhotoStorage(config());
    const model = await createArticleModel(db);
    const first = await saveModelPhoto(db, real, {
      articleModelId: model.id,
      photo,
    });
    if (first.status !== "updated") {
      throw new Error(first.status);
    }
    const failing: PhotoStorage = {
      ...real,
      delete: async () => {
        throw new Error("storage unavailable");
      },
    };
    vi.spyOn(console, "error").mockImplementation(() => {});

    const second = await saveModelPhoto(db, failing, {
      articleModelId: model.id,
      photo,
    });
    expect(second.status).toBe("updated");
    if (second.status !== "updated") {
      return;
    }
    expect(
      await db.articleModel.findUniqueOrThrow({ where: { id: model.id } }),
    ).toMatchObject({ photoKey: second.photoKey });
    // The failed deletion left the old objects behind, but the new photo is
    // still the row's key and can be removed.
    expect(await removeModelPhoto(db, failing, model.id)).toEqual({
      status: "removed",
    });
  });

  test("cleans the new objects when the database write fails", async () => {
    const stored: string[] = [];
    const real = createPhotoStorage(config());
    const storage: PhotoStorage = {
      put: async (key, body, contentType) => {
        stored.push(key);
        await real.put(key, body, contentType);
      },
      get: real.get,
      delete: async (key) => {
        await real.delete(key);
      },
    };
    const broken = {
      $transaction: async () => {
        throw new Error("database unavailable");
      },
      $queryRaw: db.$queryRaw.bind(db),
    } as unknown as PrismaClient;

    await expect(
      saveModelPhoto(broken, storage, {
        articleModelId: randomUUID(),
        photo,
      }),
    ).rejects.toThrow("database unavailable");
    // Both new keys were cleaned up again.
    expect(stored).toHaveLength(2);
    expect(await Promise.all(stored.map((key) => real.get(key)))).toEqual([
      null,
      null,
    ]);
  });

  // What a query timeout on COMMIT does: the swap lands, its promise rejects.
  function lateCommit(queryRaw: unknown) {
    return {
      $transaction: async (run: Parameters<typeof db.$transaction>[0]) => {
        await db.$transaction(run);
        throw new Error("Query read timeout");
      },
      $queryRaw: queryRaw,
    } as unknown as PrismaClient;
  }

  test.each([
    ["the row uses them", db.$queryRaw.bind(db)],
    [
      "the row cannot be read",
      async () => {
        throw new Error("database unavailable");
      },
    ],
  ])("keeps the new objects of a rejected swap when %s", async (_, read) => {
    const storage = createPhotoStorage(config());
    const model = await createArticleModel(db);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      saveModelPhoto(lateCommit(read), storage, {
        articleModelId: model.id,
        photo,
      }),
    ).rejects.toThrow("Query read timeout");
    const { photoKey } = await db.articleModel.findUniqueOrThrow({
      where: { id: model.id },
    });
    if (!photoKey) {
      throw new Error("the swap did not commit");
    }
    expect(
      (await both(storage, photoKey)).map((object) => object !== null),
    ).toEqual([true, true]);
  });

  test("removes the size that did upload when the other one fails", async () => {
    const real = createPhotoStorage(config());
    const model = await createArticleModel(db);
    const stored: string[] = [];
    const storage: PhotoStorage = {
      put: async (key, body, contentType) => {
        if (key.endsWith("-full.webp")) {
          throw new Error("storage unavailable");
        }
        stored.push(key);
        await real.put(key, body, contentType);
      },
      get: real.get,
      delete: async (key) => {
        await real.delete(key);
      },
    };

    await expect(
      saveModelPhoto(db, storage, {
        articleModelId: model.id,
        photo,
      }),
    ).rejects.toThrow("storage unavailable");
    // The thumbnail had uploaded, and its key was never stored on the row.
    expect(stored).toHaveLength(1);
    const [thumbnailKey] = stored;
    if (!thumbnailKey) {
      throw new Error("the thumbnail was not uploaded");
    }
    expect(await real.get(thumbnailKey)).toBeNull();
    expect(
      await db.articleModel.findUniqueOrThrow({ where: { id: model.id } }),
    ).toMatchObject({ photoKey: null });
  });
});
