// The database side of a costume photo. The storage module only uploads, reads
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

async function putPhoto(
  storage: PhotoStorage,
  photoKey: string,
  photo: PreparedPhoto,
) {
  await Promise.all([
    storage.put(
      storageKey(photoKey, "thumb"),
      photo.thumbnail,
      photoContentType,
    ),
    storage.put(storageKey(photoKey, "full"), photo.full, photoContentType),
  ]);
}

// Reads the key under the model's row lock, so two replacements cannot both
// keep a key that the other one is about to delete.
async function swapPhotoKey(
  client: PrismaClient,
  costumeModelId: string,
  photoKey: string | null,
) {
  return client.$transaction(async (tx) => {
    const [model] = await tx.$queryRaw<{ photoKey: string | null }[]>`
      SELECT "photoKey" FROM "CostumeModel"
      WHERE "id" = ${costumeModelId}
      FOR UPDATE`;
    if (!model) {
      return { status: "not-found" as const };
    }
    await tx.costumeModel.update({
      where: { id: costumeModelId },
      data: { photoKey },
    });
    return { status: "updated" as const, previousKey: model.photoKey };
  });
}

// A replacement uploads both new sizes first, then changes the row, then
// removes the old sizes. A database failure removes the new objects, so a
// failed replacement leaves the model as it was.
export async function saveModelPhoto(
  client: PrismaClient,
  storage: PhotoStorage,
  { costumeModelId, photo }: { costumeModelId: string; photo: PreparedPhoto },
) {
  const photoKey = randomUUID();
  await putPhoto(storage, photoKey, photo);

  let result: Awaited<ReturnType<typeof swapPhotoKey>>;
  try {
    result = await swapPhotoKey(client, costumeModelId, photoKey);
  } catch (error) {
    await deletePhoto(storage, photoKey).catch((cleanupError: unknown) => {
      logError("New photo cleanup failed", cleanupError);
    });
    throw error;
  }

  if (result.status === "not-found") {
    await deletePhoto(storage, photoKey).catch((cleanupError: unknown) => {
      logError("New photo cleanup failed", cleanupError);
    });
    return { status: "not-found" as const };
  }

  if (result.previousKey) {
    await deletePhoto(storage, result.previousKey).catch((error: unknown) => {
      // The row already points at the new photo: the visitor's action worked.
      // Only a stale object stays behind, and the next replacement retries.
      logError("Old photo deletion failed", error);
    });
  }
  return { status: "updated" as const, photoKey };
}

export async function removeModelPhoto(
  client: PrismaClient,
  storage: PhotoStorage,
  costumeModelId: string,
) {
  const result = await swapPhotoKey(client, costumeModelId, null);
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
