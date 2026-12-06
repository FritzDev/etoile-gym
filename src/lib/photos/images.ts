// Turns an uploaded phone photo into the two sizes the app stores. Sharp
// decodes the content, applies the EXIF orientation, then re-encodes it, which
// drops every metadata block, location included (docs/DECISIONS.md, 032).
import sharp from "sharp";

import {
  acceptedImageFormats,
  maxFullBytes,
  maxThumbnailBytes,
  maxUploadBytes,
} from "@/lib/photos/limits";

export {
  acceptedImageFormats,
  maxFullBytes,
  maxThumbnailBytes,
  maxUploadBytes,
};

export type PreparedPhoto = {
  full: Uint8Array;
  thumbnail: Uint8Array;
};

export type PreparePhotoResult =
  | { status: "ok"; photo: PreparedPhoto }
  | { status: "too-large" }
  | { status: "invalid-image" }
  | { status: "unsupported-image" };

type Size = { width: number; height: number };

const fullSize: Size = { width: 1200, height: 1200 };
const thumbnailSize: Size = { width: 320, height: 320 };

// Progressively smaller dimensions keep the two limits after one encode: most
// photos meet them at the first attempt, and an unusually busy one still fits
// without ever storing more than the limit.
const fullSteps: readonly Size[] = [
  fullSize,
  { width: 1000, height: 1000 },
  { width: 800, height: 800 },
  { width: 640, height: 640 },
  { width: 480, height: 480 },
  { width: 320, height: 320 },
  { width: 240, height: 240 },
];

const thumbnailSteps: readonly Size[] = [
  thumbnailSize,
  { width: 240, height: 240 },
  { width: 160, height: 160 },
];

const qualities = [80, 70, 60, 50, 40, 30, 20] as const;

async function encodeWithin(
  input: Uint8Array,
  steps: readonly Size[],
  maxBytes: number,
) {
  let smallest: Buffer | undefined;
  for (const size of steps) {
    for (const quality of qualities) {
      const output = await sharp(input)
        .rotate()
        .resize({ ...size, fit: "inside", withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
      if (output.byteLength <= maxBytes) {
        return output;
      }
      smallest = output;
    }
  }
  // Every step was too large: the last one is the smallest produced, and an
  // image this busy still must not break the upload.
  return (
    smallest ?? (await sharp(input).rotate().webp({ quality: 1 }).toBuffer())
  );
}

// Decoding fully is the content check: a text file renamed .jpg fails here, and
// so does a corrupted image. The declared MIME type and file name are never
// trusted.
async function readMetadata(input: Uint8Array) {
  try {
    const image = sharp(input, {
      failOn: "error",
      limitInputPixels: 50_000_000,
    });
    const metadata = await image.metadata();
    await image.stats();
    return metadata;
  } catch {
    return null;
  }
}

// sharp reports AVIF as "heif", like HEIC: only AV1 compression is AVIF.
// HEIC uses HEVC and stays refused, because the app does not advertise it.
function acceptedFormat(metadata: { format?: string; compression?: string }) {
  if (metadata.format === "heif") {
    return metadata.compression === "av1";
  }
  return (
    metadata.format !== undefined &&
    acceptedImageFormats.includes(
      metadata.format as (typeof acceptedImageFormats)[number],
    )
  );
}

export async function preparePhoto(
  input: Uint8Array,
): Promise<PreparePhotoResult> {
  if (input.byteLength === 0) {
    return { status: "invalid-image" };
  }
  if (input.byteLength > maxUploadBytes) {
    return { status: "too-large" };
  }

  const metadata = await readMetadata(input);
  if (!metadata) {
    return { status: "invalid-image" };
  }
  if (!acceptedFormat(metadata)) {
    return { status: "unsupported-image" };
  }

  const full = await encodeWithin(input, fullSteps, maxFullBytes);
  const thumbnail = await encodeWithin(
    input,
    thumbnailSteps,
    maxThumbnailBytes,
  );
  return { status: "ok", photo: { full, thumbnail } };
}
