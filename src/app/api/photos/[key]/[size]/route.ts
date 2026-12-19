// Serves an article photo after checking access. The bucket is private and no
// storage address reaches the browser: this app route is the only one
// (docs/DECISIONS.md, 032).
import { checkAccess } from "@/lib/auth/session";
import { logError } from "@/lib/core/log";
import {
  photoKeySchema,
  photoSizeSchema,
  storageKey,
} from "@/lib/photos/photo-url";
import { getPhotoStorage, type StoredObject } from "@/lib/photos/storage";

// A successful answer is immutable at its new key, so a second visit uses the
// browser's copy. An error is never cached.
const immutable = "private, max-age=31536000, immutable";
const noStore = "no-store";

function notFound() {
  return new Response(null, {
    status: 404,
    headers: { "Cache-Control": noStore },
  });
}

function storageFailed() {
  return new Response(null, {
    status: 502,
    headers: { "Cache-Control": noStore },
  });
}

export async function GET(
  _request: Request,
  context: RouteContext<"/api/photos/[key]/[size]">,
) {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    // Signed out and forbidden answer alike: the route reveals nothing.
    return notFound();
  }

  const { key, size } = await context.params;
  const photoKey = photoKeySchema.safeParse(key);
  const photoSize = photoSizeSchema.safeParse(size);
  if (!photoKey.success || !photoSize.success) {
    return notFound();
  }

  let object: StoredObject | null;
  try {
    object = await getPhotoStorage().get(
      storageKey(photoKey.data, photoSize.data),
    );
  } catch (error) {
    // Only the error's kind: its message, stack or fields can carry a bucket
    // address or a credential (CLAUDE.md, "This repository is public").
    logError("Photo read failed", error);
    return storageFailed();
  }
  if (!object) {
    return notFound();
  }

  return new Response(object.body.slice().buffer, {
    headers: {
      "Content-Type": object.contentType,
      "Cache-Control": immutable,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
