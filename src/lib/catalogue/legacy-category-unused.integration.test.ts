// The legacy category column is dropped by a later release, while this one is
// still serving (docs/DECISIONS.md, 083): no statement on "ArticleModel" may
// read it or return it. Prisma returns every column of a written row unless the
// query has a `select`, so these record what it really sends.
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import {
  addModel,
  editModel,
  findModel,
  readModelPages,
  setModelArchived,
} from "@/lib/catalogue/catalogue";
import { readCatalogueModel } from "@/lib/catalogue/catalogue-browse";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { setStockByColour } from "@/lib/catalogue/stock-by-colour";
import { db } from "@/lib/core/db";
import { parseStorageEnv } from "@/lib/core/env";
import { validateDataFile } from "@/lib/inventory-import/data-file";
import { runLoad } from "@/lib/inventory-import/load";
import { removeModelPhoto, saveModelPhoto } from "@/lib/photos/photos";
import { createPhotoStorage } from "@/lib/photos/storage";
import { createArticleModel } from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

const env = parseStorageEnv(process.env);
const storage = createPhotoStorage({
  endpoint: env.STORAGE_ENDPOINT,
  region: env.STORAGE_REGION,
  bucket: env.STORAGE_BUCKET,
  accessKeyId: env.STORAGE_ACCESS_KEY_ID,
  secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
});

const statements: string[] = [];
const client = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  log: [{ emit: "event", level: "query" }],
});
client.$on("query", ({ query }) => {
  statements.push(query);
});

beforeEach(async () => {
  await emptyDatabase(db);
  statements.length = 0;
});
afterAll(() => client.$disconnect());

// The column is "category": "categoryId" and the relation are other names.
function expectNoLegacyCategory() {
  const onModels = statements.filter((query) =>
    query.includes('"ArticleModel"'),
  );
  expect(onModels).not.toEqual([]);
  expect(onModels.filter((query) => query.includes('"category"'))).toEqual([]);
}

describe("no statement on an article reads or returns the legacy category", () => {
  test("editing an article", async () => {
    const { id } = await createArticleModel(db);

    const result = await editModel(client, {
      articleModelId: id,
      name: "Short modifié",
      category: startingCategoryIds.TOP,
      colors: [],
    });

    expect(result.status).toBe("updated");
    expectNoLegacyCategory();
  });

  test("changing how an article counts its stock", async () => {
    const { id } = await createArticleModel(db, { colours: ["RED"] });

    const result = await setStockByColour(client, {
      articleModelId: id,
      enabled: true,
      lines: [],
    });

    expect(result.status).toBe("converted");
    expectNoLegacyCategory();
  });

  test("saving and removing a photo", async () => {
    const { id } = await createArticleModel(db);
    const photo = {
      full: new TextEncoder().encode("full photo"),
      thumbnail: new TextEncoder().encode("thumbnail"),
    };

    const saved = await saveModelPhoto(client, storage, {
      articleModelId: id,
      photo,
    });
    const removed = await removeModelPhoto(client, storage, id);

    expect(saved.status).toBe("updated");
    expect(removed.status).toBe("removed");
    expectNoLegacyCategory();
  });

  test("creating, listing, opening and archiving an article", async () => {
    const added = await addModel(client, {
      name: "Tutu d'exemple",
      category: startingCategoryIds.TOP,
    });
    if (added.status !== "created") {
      throw new Error(added.status);
    }
    const { articleModelId } = added;

    await readModelPages(client, {
      search: "",
      category: null,
      state: "all",
    });
    await findModel(client, articleModelId);
    await readCatalogueModel(client, articleModelId);
    await setModelArchived(client, { articleModelId, archived: true });
    await setModelArchived(client, { articleModelId, archived: true });

    expectNoLegacyCategory();
  });

  test("loading an article from the inventory", async () => {
    const data = validateDataFile({
      newColours: [],
      leftOut: [],
      models: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          source: "Sample p1",
          name: "Cape d'essai",
          category: "hauts",
          colours: ["rouge"],
          photo: null,
          variants: [{ size: "M", quantity: 2 }],
        },
      ],
    });
    if (data.status !== "ok") {
      throw new Error(data.errors.join());
    }

    const done = await runLoad({
      client,
      storage,
      data: data.data,
      apply: true,
      print: () => {},
      readPhoto: async () => new Uint8Array(),
    });

    expect(done.status).toBe("done");
    expectNoLegacyCategory();
  });
});

test("the views under the old names are gone, the legacy trigger stays", async () => {
  const views = await db.$queryRaw<{ name: string }[]>`
    SELECT relname AS "name" FROM pg_class
     WHERE relnamespace = current_schema()::regnamespace
       AND (relname ILIKE '%costume%' OR relname = 'Variant')`;
  expect(views).toEqual([]);

  const triggers = await db.$queryRaw<{ name: string }[]>`
    SELECT tgname AS "name" FROM pg_trigger
     WHERE NOT tgisinternal AND tgrelid = '"ArticleModel"'::regclass`;
  expect(triggers).toEqual([{ name: "ArticleModel_legacy_category" }]);
});
