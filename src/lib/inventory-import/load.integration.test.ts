import sharp from "sharp";
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import { parseStorageEnv } from "@/lib/core/env";
import {
  type DataModel,
  validateDataFile,
} from "@/lib/inventory-import/data-file";
import { runLoad } from "@/lib/inventory-import/load";
import { createPhotoStorage } from "@/lib/photos/storage";
import { emptyDatabase } from "../../../tests/support/empty-database";

const env = parseStorageEnv(process.env);
const storage = createPhotoStorage({
  endpoint: env.STORAGE_ENDPOINT,
  region: env.STORAGE_REGION,
  bucket: env.STORAGE_BUCKET,
  accessKeyId: env.STORAGE_ACCESS_KEY_ID,
  secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
});

const photo = await sharp({
  create: { width: 40, height: 40, channels: 3, background: "#ff0000" },
})
  .jpeg()
  .toBuffer();

const cape: DataModel = {
  id: "00000000-0000-4000-8000-000000000001",
  source: "Sample p1",
  name: "Cape d'essai",
  category: "hauts",
  colours: ["rouge", "Turquoise"],
  photo: "sample.jpg",
  variants: [{ size: "M", quantity: 2 }],
};

async function load(models: DataModel[], apply = true) {
  const result = validateDataFile({
    newColours: [
      { name: "Turquoise", hex: "#40e0d0" },
      { name: "Fuchsia", hex: "#ff00ff" },
    ],
    leftOut: [{ source: "Sample p2", reason: "Blank page." }],
    models,
  });
  if (result.status !== "ok") {
    throw new Error(result.errors.join());
  }
  const lines: string[] = [];
  const done = await runLoad({
    client: db,
    storage,
    data: result.data,
    apply,
    print: (line) => lines.push(line),
    readPhoto: async (name) => {
      if (name !== "sample.jpg") {
        throw new Error("missing");
      }
      return photo;
    },
  });
  return { done, lines };
}

async function stored() {
  return db.articleModel.findMany({
    include: {
      variants: { orderBy: { sortOrder: "asc" } },
      colours: { include: { colour: true } },
    },
  });
}

beforeEach(async () => {
  await emptyDatabase(db);
  await db.colour.deleteMany({ where: { name: "Turquoise" } });
});

describe("runLoad", () => {
  test("a dry run writes nothing", async () => {
    const { done, lines } = await load([cape], false);
    expect(done.status === "done" && done.counts).toEqual({
      colours: 1,
      articles: 1,
      sizes: 1,
      photos: 1,
    });
    expect(lines).toContain("left out: Sample p2: Blank page.");
    expect(await stored()).toEqual([]);
    expect(await db.colour.count({ where: { name: "Turquoise" } })).toBe(0);
  });

  test("a second run adds nothing and keeps the stock", async () => {
    await load([cape]);
    const [first] = await stored();
    expect(first?.photoKey).not.toBeNull();
    expect(first?.colours.map(({ colour }) => colour.name).sort()).toEqual([
      "Rouge",
      "Turquoise",
    ]);
    await db.variant.updateMany({ data: { availableQty: 1 } });

    const { done, lines } = await load([
      {
        ...cape,
        variants: [
          { size: "M", quantity: 9 },
          { size: "L", quantity: 4 },
        ],
      },
    ]);

    expect(done.status === "done" && done.counts).toEqual({
      colours: 0,
      articles: 0,
      sizes: 0,
      photos: 0,
    });
    expect(lines).toContain(
      "not added, check in the app: L of Cape d'essai (Sample p1)",
    );
    const [again, ...others] = await stored();
    expect(others).toEqual([]);
    expect(again?.photoKey).toBe(first?.photoKey);
    expect(
      again?.variants.map((v) => [v.sizeValue, v.totalQty, v.availableQty]),
    ).toEqual([["M", 2, 1]]);
  });

  test("never adds a colourless size to an article that counts by colour, and reports it", async () => {
    await load([cape]);
    await db.articleModel.updateMany({ data: { stockByColour: true } });
    const before = await db.variant.count();

    const { done, lines } = await load([
      {
        ...cape,
        variants: [
          { size: "M", quantity: 9 },
          { size: "L", quantity: 4 },
        ],
      },
    ]);

    expect(done.status === "done" && done.counts.sizes).toBe(0);
    expect(lines).toContain(
      "not added, counts stock by colour, check in the app: M of Cape d'essai (Sample p1)",
    );
    expect(lines).toContain(
      "not added, counts stock by colour, check in the app: L of Cape d'essai (Sample p1)",
    );
    expect(await db.variant.count()).toBe(before);
  });

  test("adds back a missing photo, and leaves an archived article", async () => {
    await load([cape]);
    await db.articleModel.updateMany({ data: { photoKey: null } });
    const back = await load([cape]);
    expect(back.done.status === "done" && back.done.counts?.photos).toBe(1);

    await db.articleModel.updateMany({
      data: { photoKey: null, archivedAt: new Date() },
    });
    const { lines } = await load([cape]);
    expect(lines).toContain(
      "archived, left as it is: Cape d'essai (Sample p1)",
    );
    expect((await stored())[0]?.photoKey).toBeNull();
  });

  test("refuses a deactivated category or colour for a new article", async () => {
    await db.colour.updateMany({
      where: { name: "Rouge" },
      data: { deactivatedAt: new Date() },
    });
    await db.articleCategory.updateMany({
      where: { name: "Hauts" },
      data: { deactivatedAt: new Date() },
    });

    const { done } = await load([cape]);

    expect(done.status === "refused" && done.errors).toEqual([
      "Sample p1: category « hauts » is deactivated.",
      "Sample p1: colour « rouge » is deactivated.",
    ]);
    expect(await stored()).toEqual([]);
  });

  test("leaves a skipped article out, with the reason", async () => {
    const { lines } = await load([{ ...cape, skip: "Perdu" }]);
    expect(lines).toContain("left out: Cape d'essai (Sample p1): Perdu");
    expect(await stored()).toEqual([]);
  });

  test("refuses before writing anything", async () => {
    const { done } = await load([
      cape,
      {
        ...cape,
        id: "00000000-0000-4000-8000-000000000002",
        category: "Chaussures",
        colours: ["Invisible"],
        photo: "absent.jpg",
      },
    ]);
    expect(done.status === "refused" && done.errors).toHaveLength(3);
    expect(await stored()).toEqual([]);
  });

  test("reports a photo it cannot use", async () => {
    const result = validateDataFile({
      newColours: [],
      leftOut: [],
      models: [{ ...cape, colours: [] }],
    });
    if (result.status !== "ok") {
      throw new Error("invalid");
    }
    const done = await runLoad({
      client: db,
      storage,
      data: result.data,
      apply: true,
      print: () => {},
      readPhoto: async () => new TextEncoder().encode("not an image"),
    });
    expect(done.status === "done" && done.failedPhotos).toEqual([
      "Sample p1: photo invalid-image.",
    ]);
  });
});
