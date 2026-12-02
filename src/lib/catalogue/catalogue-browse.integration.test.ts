import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import {
  readCatalogueModel,
  readCatalogueModels,
} from "@/lib/catalogue/catalogue-browse";
import { db } from "@/lib/core/db";
import {
  createCostumeModel,
  createVariant,
} from "../../../tests/support/costume-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

async function archiveModel(id: string) {
  await db.costumeModel.update({
    where: { id },
    data: { archivedAt: new Date() },
  });
}

async function archiveVariant(id: string) {
  await db.variant.update({
    where: { id },
    data: { archivedAt: new Date() },
  });
}

describe("reading the catalogue as a coach", () => {
  test("models come in French order, without the archived ones", async () => {
    for (const [name, category] of [
      ["Zèbre", "TOP"],
      ["Étoile", "BOTTOM"],
      ["Alpha", "TOP"],
    ] as const) {
      await db.costumeModel.create({ data: { name, category } });
    }
    const archived = await createCostumeModel(db);
    await archiveModel(archived.id);

    const models = await readCatalogueModels(db);

    expect(models.map(({ name }) => name)).toEqual([
      "Alpha",
      "Étoile",
      "Zèbre",
    ]);
    expect(models.map(({ id }) => id)).not.toContain(archived.id);
  });

  test("a model comes with its active sizes in order, and what is out", async () => {
    const model = await createCostumeModel(db);
    await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "M",
      totalQty: 5,
      availableQty: 2,
      colors: ["BLUE", "RED"],
    });
    const second = await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "S",
      totalQty: 3,
    });
    const hidden = await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "XL",
      totalQty: 4,
    });
    await db.variant.update({
      where: { id: second.id },
      data: { sortOrder: 1 },
    });
    await archiveVariant(hidden.id);

    const [found] = await readCatalogueModels(db);

    expect(found?.variants.map(({ label }) => label)).toEqual(["M", "S"]);
    expect(found?.variants.find(({ label }) => label === "M")).toMatchObject({
      totalQty: 5,
      availableQty: 2,
      outQty: 3,
    });
    expect(
      found?.variants
        .find(({ label }) => label === "M")
        ?.colors.map(({ name }) => name),
    ).toEqual(["Rouge", "Bleu"]);
  });

  test("a variant comes with its colours in the list's order", async () => {
    const model = await createCostumeModel(db);
    await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "ADULT",
      sizeType: "ONE_SIZE",
      totalQty: 2,
      colors: ["NAVY", "WHITE"],
    });

    const [found] = await readCatalogueModels(db);

    expect(found?.variants[0]?.colors.map(({ name }) => name)).toEqual([
      "Blanc",
      "Bleu marine",
    ]);
  });

  test("an active model without an active size is still listed", async () => {
    const model = await createCostumeModel(db);
    const variant = await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "S",
    });
    await archiveVariant(variant.id);

    const models = await readCatalogueModels(db);

    expect(models).toHaveLength(1);
    expect(models[0]?.variants).toEqual([]);
  });
});

describe("the detail of a model", () => {
  test("has the active sizes with their available and total quantities", async () => {
    const model = await createCostumeModel(db);
    await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "7",
      sizeType: "AGE",
      totalQty: 5,
      availableQty: 2,
    });
    const archived = await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "8",
      sizeType: "AGE",
      totalQty: 4,
    });
    await archiveVariant(archived.id);

    const found = await readCatalogueModel(db, model.id);

    expect(found?.variants).toHaveLength(1);
    expect(found?.variants[0]).toMatchObject({
      sizeValue: "7",
      sizeType: "AGE",
      totalQty: 5,
      availableQty: 2,
      outQty: 3,
    });
  });

  test("an archived model, or an unknown one, has no detail page", async () => {
    const archived = await createCostumeModel(db);
    await archiveModel(archived.id);

    expect(await readCatalogueModel(db, archived.id)).toBeNull();
    expect(await readCatalogueModel(db, randomUUID())).toBeNull();
  });

  test("reads the stock again on each request", async () => {
    const variant = await createVariant(db, {
      sizeValue: "M",
      totalQty: 5,
      availableQty: 5,
    });

    expect(
      (await readCatalogueModel(db, variant.costumeModelId))?.variants[0]
        ?.availableQty,
    ).toBe(5);

    // A reservation lands between two loads of the page.
    await db.variant.update({
      where: { id: variant.id },
      data: { availableQty: 2 },
    });

    expect(
      (await readCatalogueModel(db, variant.costumeModelId))?.variants[0]
        ?.availableQty,
    ).toBe(2);
    expect((await readCatalogueModels(db))[0]?.variants[0]?.availableQty).toBe(
      2,
    );
  });
});
