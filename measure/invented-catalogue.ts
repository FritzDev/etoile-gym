// The invented data a visit is measured on: one page of articles, each with
// sizes, colours and a photo prepared as the app prepares an upload.
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import type { PrismaClient } from "../src/generated/prisma/client.ts";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import { startingColourIds } from "../src/lib/catalogue/colors.ts";
import { parseStorageEnv, parseTestStorageEnv } from "../src/lib/core/env.ts";
import { preparePhoto } from "../src/lib/photos/images.ts";
import { storageKey } from "../src/lib/photos/photo-url.ts";
import { createPhotoStorage } from "../src/lib/photos/storage.ts";

// The catalogue's first page.
export const articleCount = 20;

// Many small shapes and a light grain, tuned to come out near the limits the app
// keeps: about 25 KB for a thumbnail and 175 KB for a full photo.
async function inventedPhoto(index: number) {
  const width = 1200;
  const height = 900;
  const shapes = Array.from({ length: 600 }, (_, shape) => {
    const seed = (index + 1) * (shape + 7);
    return `<circle cx="${(seed * 97) % width}" cy="${(seed * 61) % height}" r="${4 + (seed % 30)}" fill="hsl(${(seed * 37) % 360},60%,${30 + (seed % 45)}%)"/>`;
  }).join("");
  const grain = await sharp(randomBytes(width * height * 3), {
    raw: { width, height, channels: 3 },
  })
    .ensureAlpha(0.12)
    .png()
    .toBuffer();
  const input = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ddd"/>${shapes}</svg>`,
    ),
  )
    .composite([{ input: grain }])
    .jpeg({ quality: 90 })
    .toBuffer();
  const prepared = await preparePhoto(input);
  if (prepared.status !== "ok") {
    throw new Error(`An invented photo was refused: ${prepared.status}`);
  }
  return prepared.photo;
}

export async function addInventedCatalogue(client: PrismaClient) {
  const env = parseStorageEnv(process.env);
  const storage = createPhotoStorage({
    endpoint: env.STORAGE_ENDPOINT,
    region: env.STORAGE_REGION,
    // The bucket the measured server reads.
    bucket: parseTestStorageEnv(process.env).TEST_STORAGE_BUCKET,
    accessKeyId: env.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
  });
  const categories = Object.values(startingCategoryIds);
  const colours = Object.values(startingColourIds);
  const photoKeys: string[] = [];
  let firstId = "";

  for (let index = 0; index < articleCount; index += 1) {
    const photoKey = randomUUID();
    const { full, thumbnail } = await inventedPhoto(index);
    await storage.put(storageKey(photoKey, "full"), full, "image/webp");
    await storage.put(storageKey(photoKey, "thumb"), thumbnail, "image/webp");
    photoKeys.push(photoKey);
    const model = await client.articleModel.create({
      data: {
        name: `Article d’exemple ${String(index + 1).padStart(2, "0")}`,
        photoKey,
        categoryId: categories[index % categories.length] as string,
        colours: {
          create: [0, 1].map((shift) => ({
            colourId: colours[(index + shift) % colours.length] as string,
          })),
        },
        variants: {
          create: ["8", "10", "12", "14"].map((sizeValue, sortOrder) => ({
            sizeType: "AGE" as const,
            sizeValue,
            sortOrder,
            totalQty: 3,
            availableQty: 3,
          })),
        },
      },
    });
    firstId ||= model.id;
  }

  return {
    firstId,
    async removePhotos() {
      for (const key of photoKeys) {
        await storage.delete(storageKey(key, "full"));
        await storage.delete(storageKey(key, "thumb"));
      }
    },
  };
}
