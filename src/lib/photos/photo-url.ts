// Photo keys and the app route that serves them. A key is a fresh UUID for
// every upload, so a replaced photo has a new address and a browser cache can
// keep the old one immutable (docs/DECISIONS.md, 032).
import { z } from "zod";

export const photoSizes = ["thumb", "full"] as const;
export type PhotoSize = (typeof photoSizes)[number];

export const photoSizeSchema = z.enum(photoSizes);
export const photoKeySchema = z.uuid();

// Both stored sizes of one photo share the key and differ by their suffix: a
// replacement deletes both, and never touches another photo.
export function storageKey(photoKey: string, size: PhotoSize) {
  return `photos/${photoKey}-${size}.webp`;
}

// The browser only ever sees this app route, never a storage address. The route
// checks access before it reads the object.
export function photoUrl(photoKey: string, size: PhotoSize) {
  return `/api/photos/${photoKey}/${size}`;
}
