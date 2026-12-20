"use server";

// Managing an article's photo. Each action is a public endpoint: it checks for
// an admin before it looks at its input (docs/DECISIONS.md, 024). Only actions
// are exported.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";
import type {
  PhotoErrors,
  RemovePhotoResult,
  UploadPhotoResult,
} from "@/lib/photos/action-results";
import {
  maxUploadBytes,
  type PreparePhotoResult,
  preparePhoto,
} from "@/lib/photos/images";
import {
  photoInvalidMessage,
  photoTooLargeMessage,
  photoUnsupportedMessage,
} from "@/lib/photos/messages";
import { photoTargetSchema } from "@/lib/photos/photo-schemas";
import { removeModelPhoto, saveModelPhoto } from "@/lib/photos/photos";
import { getPhotoStorage } from "@/lib/photos/storage";

function refusedPhoto(
  result: Exclude<PreparePhotoResult, { status: "ok" }>,
): PhotoErrors {
  const message =
    result.status === "too-large"
      ? photoTooLargeMessage
      : result.status === "unsupported-image"
        ? photoUnsupportedMessage
        : photoInvalidMessage;
  return { photo: message };
}

export async function uploadModelPhoto(
  input: unknown,
): Promise<UploadPhotoResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  if (!(input instanceof FormData)) {
    return { status: "invalid" };
  }
  const parsed = photoTargetSchema.safeParse({
    articleModelId: input.get("articleModelId"),
  });
  if (!parsed.success) {
    return { status: "invalid" };
  }

  const file = input.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return { status: "invalid-fields", errors: { photo: photoInvalidMessage } };
  }
  if (file.size > maxUploadBytes) {
    return {
      status: "invalid-fields",
      errors: { photo: photoTooLargeMessage },
    };
  }

  const prepared = await preparePhoto(new Uint8Array(await file.arrayBuffer()));
  if (prepared.status !== "ok") {
    return {
      status: "invalid-fields",
      errors: refusedPhoto(prepared),
    };
  }

  return attempt("Photo upload failed", async () => {
    const result = await saveModelPhoto(db, getPhotoStorage(), {
      articleModelId: parsed.data.articleModelId,
      photo: prepared.photo,
    });
    if (result.status === "updated") {
      refresh();
    }
    return result;
  });
}

export async function deleteModelPhoto(
  input: unknown,
): Promise<RemovePhotoResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = photoTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Photo removal failed", async () => {
    const result = await removeModelPhoto(
      db,
      getPhotoStorage(),
      parsed.data.articleModelId,
    );
    if (result.status === "removed") {
      refresh();
    }
    return result;
  });
}
