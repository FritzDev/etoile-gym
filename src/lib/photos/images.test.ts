import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { describe, expect, test } from "vitest";
import {
  maxFullBytes,
  maxThumbnailBytes,
  maxUploadBytes,
  preparePhoto,
} from "@/lib/photos/images";

async function photoWithMetadata() {
  const base = await sharp({
    create: {
      width: 2400,
      height: 1600,
      channels: 3,
      background: { r: 30, g: 90, b: 200 },
    },
  })
    .jpeg()
    .toBuffer();
  return sharp(base)
    .withExif({
      IFD0: { Copyright: "Etoile Gym" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "50/1 57/1 0/1",
        GPSLongitudeRef: "E",
        GPSLongitude: "1/1 51/1 0/1",
      },
    })
    .jpeg()
    .toBuffer();
}

async function busyPhoto() {
  const width = 900;
  const height = 900;
  return sharp(randomBytes(width * height * 3), {
    raw: { width, height, channels: 3 },
  })
    .jpeg({ quality: 95 })
    .toBuffer();
}

describe("preparePhoto", () => {
  test("makes a small thumbnail and a full photo, without metadata", async () => {
    const input = await photoWithMetadata();
    const source = await sharp(input).metadata();
    expect(source.exif).toBeDefined();

    const result = await preparePhoto(input);

    expect(result.status).toBe("ok");
    if (result.status !== "ok") {
      return;
    }
    const full = await sharp(result.photo.full).metadata();
    const thumbnail = await sharp(result.photo.thumbnail).metadata();
    expect(full.format).toBe("webp");
    expect(thumbnail.format).toBe("webp");
    expect(full.width).toBeLessThanOrEqual(1200);
    expect(full.height).toBeLessThanOrEqual(1200);
    expect(thumbnail.width).toBeLessThanOrEqual(320);
    expect(thumbnail.height).toBeLessThanOrEqual(320);
    expect(result.photo.full.byteLength).toBeLessThanOrEqual(maxFullBytes);
    expect(result.photo.thumbnail.byteLength).toBeLessThanOrEqual(
      maxThumbnailBytes,
    );
    // Location and every other block are gone: sharp re-encodes without them.
    expect(full.exif).toBeUndefined();
    expect(full.orientation).toBeUndefined();
    expect(thumbnail.exif).toBeUndefined();
    expect(thumbnail.orientation).toBeUndefined();
  });

  test("applies the EXIF orientation before resizing", async () => {
    const base = await sharp({
      create: {
        width: 900,
        height: 500,
        channels: 3,
        background: { r: 200, g: 20, b: 20 },
      },
    })
      .jpeg()
      .toBuffer();
    const rotated = await sharp(base)
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    const result = await preparePhoto(rotated);

    expect(result.status).toBe("ok");
    if (result.status !== "ok") {
      return;
    }
    const full = await sharp(result.photo.full).metadata();
    // Orientation 6 is a quarter turn: the stored photo is portrait.
    expect(full.width).toBeLessThan(full.height ?? 0);
  });

  test("accepts an AVIF photo, which sharp reports as heif", async () => {
    const input = await sharp({
      create: {
        width: 640,
        height: 480,
        channels: 3,
        background: { r: 20, g: 120, b: 200 },
      },
    })
      .avif()
      .toBuffer();
    const source = await sharp(input).metadata();
    expect(source.format).toBe("heif");
    expect(source.compression).toBe("av1");

    const result = await preparePhoto(input);

    expect(result.status).toBe("ok");
  });

  test("keeps even a busy photo under both size limits", async () => {
    const input = await busyPhoto();

    const result = await preparePhoto(input);

    expect(result.status).toBe("ok");
    if (result.status !== "ok") {
      return;
    }
    expect(result.photo.full.byteLength).toBeLessThanOrEqual(maxFullBytes);
    expect(result.photo.thumbnail.byteLength).toBeLessThanOrEqual(
      maxThumbnailBytes,
    );
  }, 30_000); // A noisy image makes sharp try several dimensions and qualities.

  test.each([
    ["an empty file", new Uint8Array()],
    ["text renamed to an image", new TextEncoder().encode("not an image")],
  ])("refuses %s", async (_case, input) => {
    expect(await preparePhoto(input)).toEqual({ status: "invalid-image" });
  });

  test("refuses a file above the stated size before decoding it", async () => {
    expect(await preparePhoto(new Uint8Array(maxUploadBytes + 1))).toEqual({
      status: "too-large",
    });
  });

  test("refuses a format it does not serve", async () => {
    const gif = await sharp({
      create: {
        width: 10,
        height: 10,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .gif()
      .toBuffer();

    expect(await preparePhoto(gif)).toEqual({ status: "unsupported-image" });
  });
});
