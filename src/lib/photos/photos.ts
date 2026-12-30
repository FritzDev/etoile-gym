// The database side of an article photo. The storage module only uploads, reads
// and deletes (docs/DECISIONS.md, 032); this module decides which keys belong
// to a model and removes the previous ones after a replacement.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { logError } from "@/lib/core/log";
import type { PreparedPhoto } from "@/lib/photos/images";
import { photoSizes, storageKey } from "@/lib/photos/photo-url";
import type { PhotoStorage } from "@/lib/photos/storage";

const photoContentType = "image/webp";

async function deletePhoto(storage: PhotoStorage, photoKey: string) {
  await Promise.all(
    photoSizes.map((size) => storage.delete(storageKey(photoKey, size))),
  );
}

async function deleteNewPhoto(storage: PhotoStorage, photoKey: string) {
  await deletePhoto(storage, photoKey).catch((cleanupError: unknown) => {
    logError("New photo cleanup failed", cleanupError);
  });
}

async function putPhoto(
  storage: PhotoStorage,
  photoKey: string,
  photo: PreparedPhoto,
) {
  // Both uploads must finish before a failure can clean either one up: one may
  // succeed while the other fails, and its key is never written to the row.
  const outcomes = await Promise.allSettled([
    storage.put(
      storageKey(photoKey, "thumb"),
      photo.thumbnail,
      photoContentType,
    ),
    storage.put(storageKey(photoKey, "full"), photo.full, photoContentType),
  ]);
  for (const outcome of outcomes) {
    if (outcome.status === "rejected") {
      throw outcome.reason;
    }
  }
}

// Reads the key under the model's row lock, so two replacements cannot both
// keep a key that the other one is about to delete.
async function swapPhotoKey(
  client: PrismaClient,
  articleModelId: string,
  photoKey: string | null,
) {
  return client.$transaction(async (tx) => {
    const [model] = await tx.$queryRaw<{ photoKey: string | null }[]>`
      SELECT "photoKey" FROM "ArticleModel"
      WHERE "id" = ${articleModelId}
      FOR UPDATE`;
    if (!model) {
      return { status: "not-found" as const };
    }
    await tx.articleModel.update({
      where: { id: articleModelId },
      data: { photoKey },
      // Without the legacy category column (docs/DECISIONS.md, 083).
      select: { id: true },
    });
    return { status: "updated" as const, previousKey: model.photoKey };
  });
}

// A rejected swap may still have committed: the query timeout (core/db.ts) stops
// waiting for COMMIT without cancelling it. The locking read waits for a swap
// still in flight. When in doubt, the new objects stay.
async function isKeyUnused(
  client: PrismaClient,
  articleModelId: string,
  photoKey: string,
) {
  try {
    const [model] = await client.$queryRaw<{ photoKey: string | null }[]>`
      SELECT "photoKey" FROM "ArticleModel"
      WHERE "id" = ${articleModelId}
      FOR SHARE`;
    return model?.photoKey !== photoKey;
  } catch (error) {
    // The only trace of objects that no row may point at.
    logError("New photo kept: its row could not be read", error);
    return false;
  }
}

// A replacement uploads both new sizes first, then changes the row, then
// removes the old sizes. A failed upload removes the new objects; so does a
// failed database write, unless the row may use them.
export async function saveModelPhoto(
  client: PrismaClient,
  storage: PhotoStorage,
  { articleModelId, photo }: { articleModelId: string; photo: PreparedPhoto },
) {
  const photoKey = randomUUID();

  try {
    await putPhoto(storage, photoKey, photo);
  } catch (error) {
    await deleteNewPhoto(storage, photoKey);
    throw error;
  }

  let result: Awaited<ReturnType<typeof swapPhotoKey>>;
  try {
    result = await swapPhotoKey(client, articleModelId, photoKey);
  } catch (error) {
    if (await isKeyUnused(client, articleModelId, photoKey)) {
      await deleteNewPhoto(storage, photoKey);
    }
    throw error;
  }

  if (result.status === "not-found") {
    await deleteNewPhoto(storage, photoKey);
    return { status: "not-found" as const };
  }

  if (result.previousKey) {
    await deletePhoto(storage, result.previousKey).catch((error: unknown) => {
      // The row already points at the new photo: the visitor's action worked.
      // The unreferenced old objects stay in the bucket, and no later write
      // can find them again, so this log is their only trace.
      logError("Old photo deletion failed", error);
    });
  }
  return { status: "updated" as const, photoKey };
}

export async function removeModelPhoto(
  client: PrismaClient,
  storage: PhotoStorage,
  articleModelId: string,
) {
  const result = await swapPhotoKey(client, articleModelId, null);
  if (result.status === "not-found") {
    return { status: "not-found" as const };
  }
  if (!result.previousKey) {
    return { status: "no-photo" as const };
  }
  await deletePhoto(storage, result.previousKey).catch((error: unknown) => {
    logError("Removed photo deletion failed", error);
  });
  return { status: "removed" as const };
}
