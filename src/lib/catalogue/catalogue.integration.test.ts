import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import {
  addModel,
  addVariant,
  editModel,
  findModel,
  nextVariantSortOrder,
  parseModelFilters,
  parseVariantState,
  readModelPages,
  setModelArchived,
  setVariantArchived,
  updateVariant,
} from "@/lib/catalogue/catalogue";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import {
  type StartingColourKey,
  startingColourIds,
} from "@/lib/catalogue/colors";
import { db } from "@/lib/core/db";
import { decodePageCursor } from "@/lib/core/pagination";
import {
  createArticleModel,
  createCoach,
  createTeam,
  createVariant,
} from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

const colour = (key: StartingColourKey) => startingColourIds[key];

const stored = (id: string) => db.variant.findUniqueOrThrow({ where: { id } });
const modelOf = (id: string) =>
  db.articleModel.findUniqueOrThrow({ where: { id } });
// The model as the screens read it: its category row, never the legacy column.
const categoryOf = async (id: string) => {
  const found = await findModel(db, id);
  if (!found) {
    throw new Error(`the model ${id} is missing`);
  }
  return found.category;
};

async function variantFields(id: string) {
  const variant = await stored(id);
  return {
    variantId: id,
    sizeValue: variant.sizeValue,
    sizeType: variant.sizeType,
    sortOrder: variant.sortOrder,
  };
}

function changeTotal(id: string, previousTotal: number, totalQty: number) {
  return variantFields(id).then((fields) =>
    updateVariant(db, { ...fields, previousTotal, totalQty }),
  );
}

// A booking as the reservation engine will write it: one transaction, a
// conditional decrement, and the line that explains the stock taken.
async function book(coachId: string, variantId: string, quantity: number) {
  const team = await createTeam(db, {
    name: `Équipe ${randomUUID()}`,
    coachIds: [coachId],
  });
  return db.$transaction(async (tx) => {
    const reservation = await tx.reservation.create({
      data: {
        coachId,
        teamId: team.id,
        teamName: team.name,
        submissionId: randomUUID(),
        confirmationResult: {},
      },
    });
    const { count } = await tx.variant.updateMany({
      where: {
        id: variantId,
        availableQty: { gte: quantity },
        archivedAt: null,
      },
      data: { availableQty: { decrement: quantity } },
    });
    if (count !== 1) {
      throw new Error("not enough stock");
    }
    const line = await tx.reservationLine.create({
      data: { reservationId: reservation.id, variantId, quantity },
    });
    return { reservationId: reservation.id, lineId: line.id };
  });
}

// A return: available comes back by what was returned, total loses what is
// missing, and the reservation closes.
async function recordReturn({
  userId,
  reservationId,
  lineId,
  variantId,
  returnedQty,
  missingQty,
}: {
  userId: string;
  reservationId: string;
  lineId: string;
  variantId: string;
  returnedQty: number;
  missingQty: number;
}) {
  await db.$transaction(async (tx) => {
    await tx.reservation.update({
      where: { id: reservationId },
      data: {
        status: "RETURNED",
        checkedOutAt: new Date(),
        checkedOutById: userId,
        returnedAt: new Date(),
        returnedById: userId,
      },
    });
    await tx.reservationLine.update({
      where: { id: lineId },
      data: { returnedQty },
    });
    await tx.variant.update({
      where: { id: variantId },
      data: {
        totalQty: { decrement: missingQty },
        availableQty: { increment: returnedQty },
      },
    });
  });
}

// What is still out on reservations.
async function quantityOut(variantId: string) {
  const [row] = await db.$queryRaw<{ total: bigint }[]>`
    SELECT COALESCE(sum("ReservationLine"."quantity"), 0)::bigint AS total
    FROM "ReservationLine"
    JOIN "Reservation" ON "Reservation"."id" = "ReservationLine"."reservationId"
    WHERE "ReservationLine"."variantId" = ${variantId}
      AND "ReservationLine"."removedAt" IS NULL
      AND "Reservation"."status" IN ('RESERVED', 'CHECKED_OUT')`;
  return Number(row?.total ?? 0);
}

describe("reading the catalogue", () => {
  test("models come in French order, archived or not", async () => {
    await addModel(db, { name: "Zèbre", category: startingCategoryIds.TOP });
    await addModel(db, {
      name: "Étoile",
      category: startingCategoryIds.BOTTOM,
    });
    await addModel(db, { name: "Alpha", category: startingCategoryIds.TOP });

    const models = (
      await readModelPages(db, parseModelFilters({ state: "all" }))
    ).items;

    expect(models.map(({ name }) => name)).toEqual([
      "Alpha",
      "Étoile",
      "Zèbre",
    ]);
    expect(models.map(({ archived }) => archived)).toEqual([
      false,
      false,
      false,
    ]);
  });

  test("models with the same name keep a steady order", async () => {
    const first = await addModel(db, {
      name: "Tutus",
      category: startingCategoryIds.TOP,
    });
    const second = await addModel(db, {
      name: "Tutus",
      category: startingCategoryIds.BOTTOM,
    });
    if (first.status !== "created" || second.status !== "created") {
      throw new Error("setup");
    }

    const models = (
      await readModelPages(db, parseModelFilters({ state: "all" }))
    ).items;

    expect(models.map(({ id }) => id)).toEqual(
      [first.articleModelId, second.articleModelId].sort((a, b) =>
        a.localeCompare(b),
      ),
    );
  });

  test("a model comes with its variants in order, and what is out", async () => {
    const model = await createArticleModel(db);
    await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "M",
      sortOrder: 1,
      totalQty: 5,
      availableQty: 3,
    });
    await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      sortOrder: 2,
      totalQty: 4,
    });
    await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "L",
      sortOrder: 0,
      totalQty: 2,
    });

    const found = await findModel(db, model.id);

    expect(found?.variants.map(({ label }) => label)).toEqual(["L", "M", "S"]);
    expect(
      found?.variants.find(({ sizeValue }) => sizeValue === "M"),
    ).toMatchObject({
      totalQty: 5,
      availableQty: 3,
      outQty: 2,
    });
  });

  test("an unknown model is null", async () => {
    expect(await findModel(db, randomUUID())).toBeNull();
  });
});

describe("models", () => {
  test("are created with the one spelling and edited", async () => {
    const created = await addModel(db, {
      name: "  Tutus\u200B\u00A0 rouges ",
      category: startingCategoryIds.BOTTOM,
    });
    if (created.status !== "created") {
      throw new Error(created.status);
    }
    expect(await modelOf(created.articleModelId)).toMatchObject({
      name: "Tutus rouges",
    });
    expect(await categoryOf(created.articleModelId)).toMatchObject({
      id: startingCategoryIds.BOTTOM,
    });

    expect(
      await editModel(db, {
        articleModelId: created.articleModelId,
        name: "Tutus écarlates",
        category: startingCategoryIds.TOP,
        colors: [],
      }),
    ).toEqual({ status: "updated" });
    expect(await modelOf(created.articleModelId)).toMatchObject({
      name: "Tutus écarlates",
    });
    expect(await categoryOf(created.articleModelId)).toMatchObject({
      id: startingCategoryIds.TOP,
    });

    expect(
      await editModel(db, {
        articleModelId: randomUUID(),
        name: "Inconnu",
        category: startingCategoryIds.TOP,
        colors: [],
      }),
    ).toEqual({ status: "not-found" });
  });

  test("keep their colours in the list's order, and an edit replaces them", async () => {
    const created = await addModel(db, {
      name: "Tutus",
      category: startingCategoryIds.BOTTOM,
      colors: [colour("BLUE"), colour("RED")],
    });
    if (created.status !== "created") {
      throw new Error(created.status);
    }

    // The database keeps the rows; the read puts them in the list's order.
    expect(
      (await findModel(db, created.articleModelId))?.colours.map(
        ({ name }) => name,
      ),
    ).toEqual(["Rouge", "Bleu"]);
    expect(
      (await readModelPages(db, parseModelFilters({ state: "all" }))).items[0],
    ).toMatchObject({
      id: created.articleModelId,
      colours: expect.any(Array),
    });

    expect(
      await editModel(db, {
        articleModelId: created.articleModelId,
        name: "Tutus",
        category: startingCategoryIds.BOTTOM,
        colors: [colour("GREEN")],
      }),
    ).toEqual({ status: "updated" });
    expect(
      (await findModel(db, created.articleModelId))?.colours.map(
        ({ name }) => name,
      ),
    ).toEqual(["Vert"]);
    expect(await db.articleModelColour.count()).toBe(1);
  });

  test("refuse a colour that is not active", async () => {
    await db.colour.update({
      where: { id: startingColourIds.RED },
      data: { deactivatedAt: new Date() },
    });

    expect(
      await addModel(db, {
        name: "Tutus",
        category: startingCategoryIds.BOTTOM,
        colors: [startingColourIds.RED],
      }),
    ).toEqual({ status: "color-unavailable" });
    expect(await db.articleModel.count()).toBe(0);
  });

  test("refuse a category that is not active", async () => {
    await db.articleCategory.update({
      where: { id: startingCategoryIds.TOP },
      data: { deactivatedAt: new Date() },
    });

    expect(
      await addModel(db, {
        name: "Tutus",
        category: startingCategoryIds.TOP,
      }),
    ).toEqual({ status: "category-unavailable" });
    expect(
      await editModel(db, {
        articleModelId: randomUUID(),
        name: "Inconnu",
        category: startingCategoryIds.TOP,
        colors: [],
      }),
    ).toEqual({ status: "not-found" });
    expect(await db.articleModel.count()).toBe(0);
  });

  test("keep a deactivated category they already have, but no other", async () => {
    const created = await addModel(db, {
      name: "Tutus",
      category: startingCategoryIds.TOP,
    });
    if (created.status !== "created") {
      throw new Error(created.status);
    }
    await db.articleCategory.updateMany({
      data: { deactivatedAt: new Date() },
    });

    // The model's own deactivated category can be kept.
    expect(
      await editModel(db, {
        articleModelId: created.articleModelId,
        name: "Tutus",
        category: startingCategoryIds.TOP,
        colors: [],
      }),
    ).toEqual({ status: "updated" });
    // Another deactivated category cannot be newly chosen.
    expect(
      await editModel(db, {
        articleModelId: created.articleModelId,
        name: "Tutus",
        category: startingCategoryIds.BOTTOM,
        colors: [],
      }),
    ).toEqual({ status: "category-unavailable" });
    // The model keeps its category.
    expect(await categoryOf(created.articleModelId)).toMatchObject({
      id: startingCategoryIds.TOP,
    });
  });

  test("keep a deactivated colour they already have, and can remove it", async () => {
    const model = await createArticleModel(db, { colours: ["RED"] });
    await db.colour.update({
      where: { id: startingColourIds.RED },
      data: { deactivatedAt: new Date() },
    });

    // The deactivated colour is still read, with its deactivated state.
    expect((await findModel(db, model.id))?.colours).toMatchObject([
      { name: "Rouge", active: false },
    ]);
    // Keeping it is allowed.
    expect(
      await editModel(db, {
        articleModelId: model.id,
        name: "Short d'exemple",
        category: startingCategoryIds.BOTTOM,
        colors: [startingColourIds.RED],
      }),
    ).toEqual({ status: "updated" });
    // Removing it is allowed.
    expect(
      await editModel(db, {
        articleModelId: model.id,
        name: "Short d'exemple",
        category: startingCategoryIds.BOTTOM,
        colors: [],
      }),
    ).toEqual({ status: "updated" });
    expect(await db.articleModelColour.count()).toBe(0);
    // It cannot be added again.
    expect(
      await editModel(db, {
        articleModelId: model.id,
        name: "Short d'exemple",
        category: startingCategoryIds.BOTTOM,
        colors: [startingColourIds.RED],
      }),
    ).toEqual({ status: "color-unavailable" });
  });

  test("are archived and restored without touching their variants", async () => {
    const model = await createArticleModel(db);
    const variant = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
    });

    expect(
      await setModelArchived(db, {
        articleModelId: model.id,
        archived: true,
      }),
    ).toEqual({ status: "archived" });
    expect((await modelOf(model.id)).archivedAt).toBeInstanceOf(Date);
    expect((await stored(variant.id)).archivedAt).toBeNull();
    expect((await findModel(db, model.id))?.archived).toBe(true);

    expect(
      await setModelArchived(db, {
        articleModelId: model.id,
        archived: true,
      }),
    ).toEqual({ status: "already-archived" });
    expect(
      await setModelArchived(db, {
        articleModelId: model.id,
        archived: false,
      }),
    ).toEqual({ status: "restored" });
    expect((await modelOf(model.id)).archivedAt).toBeNull();
    expect(
      await setModelArchived(db, {
        articleModelId: model.id,
        archived: false,
      }),
    ).toEqual({ status: "already-active" });
    expect(
      await setModelArchived(db, {
        articleModelId: randomUUID(),
        archived: true,
      }),
    ).toEqual({ status: "not-found" });
  });
});

describe("variants and their sizes", () => {
  test("are created with a value of the list and both quantities equal", async () => {
    const model = await createArticleModel(db);

    const result = await addVariant(db, {
      articleModelId: model.id,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 2,
      totalQty: 6,
    });

    if (result.status !== "created") {
      throw new Error(result.status);
    }
    expect(await stored(result.variantId)).toMatchObject({
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 2,
      totalQty: 6,
      availableQty: 6,
    });
    expect((await findModel(db, model.id))?.variants[0]?.label).toBe("7 ans");
  });

  test("an archived size is refused with the variant to restore", async () => {
    const model = await createArticleModel(db);
    const created = await addVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      sizeType: "LETTER",
      sortOrder: 0,
      totalQty: 3,
    });
    if (created.status !== "created") {
      throw new Error(created.status);
    }
    await setVariantArchived(db, {
      variantId: created.variantId,
      archived: true,
    });

    expect(
      await addVariant(db, {
        articleModelId: model.id,
        sizeValue: "S",
        sizeType: "LETTER",
        sortOrder: 1,
        totalQty: 1,
      }),
    ).toEqual({
      status: "size-taken",
      archived: true,
      variantId: created.variantId,
      label: "S",
    });

    expect(
      await setVariantArchived(db, {
        variantId: created.variantId,
        archived: false,
      }),
    ).toEqual({ status: "restored" });
    expect(
      await addVariant(db, {
        articleModelId: model.id,
        sizeValue: "S",
        sizeType: "LETTER",
        sortOrder: 1,
        totalQty: 1,
      }),
    ).toMatchObject({ status: "size-taken", archived: false });
  });

  test("reads the active sizes by default and the archived ones on request", async () => {
    const model = await createArticleModel(db);
    const active = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      sortOrder: 0,
    });
    const archived = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "M",
      sortOrder: 1,
    });
    await setVariantArchived(db, {
      variantId: archived.id,
      archived: true,
    });

    expect(parseVariantState(undefined)).toBe("active");
    expect(parseVariantState("archived")).toBe("archived");
    expect(parseVariantState("all")).toBe("all");
    expect(parseVariantState("nonsense")).toBe("active");

    expect(
      (await findModel(db, model.id))?.variants.map(({ id }) => id),
    ).toEqual([active.id]);
    expect(
      (await findModel(db, model.id, "archived"))?.variants.map(({ id }) => id),
    ).toEqual([archived.id]);
    expect(
      (await findModel(db, model.id, "all"))?.variants.map(({ id }) => id),
    ).toEqual([active.id, archived.id]);
    // The next size's order comes from every size, archived ones included.
    expect(await nextVariantSortOrder(db, model.id)).toBe(2);
  });

  test("an archived model refuses a new size", async () => {
    const model = await createArticleModel(db);
    await setModelArchived(db, {
      articleModelId: model.id,
      archived: true,
    });

    expect(
      await addVariant(db, {
        articleModelId: model.id,
        sizeValue: "M",
        sizeType: "LETTER",
        sortOrder: 0,
        totalQty: 2,
      }),
    ).toEqual({ status: "model-archived" });
    expect(
      await db.variant.count({ where: { articleModelId: model.id } }),
    ).toBe(0);

    await setModelArchived(db, {
      articleModelId: model.id,
      archived: false,
    });
    expect(
      await addVariant(db, {
        articleModelId: model.id,
        sizeValue: "M",
        sizeType: "LETTER",
        sortOrder: 0,
        totalQty: 2,
      }),
    ).toMatchObject({ status: "created" });
  });

  test("two additions of one size at once make one variant", async () => {
    const model = await createArticleModel(db);

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        addVariant(db, {
          articleModelId: model.id,
          sizeValue: "XS",
          sizeType: "LETTER",
          sortOrder: index,
          totalQty: 1,
        }),
      ),
    );

    expect(results.filter(({ status }) => status === "created")).toHaveLength(
      1,
    );
    expect(
      results.filter(({ status }) => status === "size-taken"),
    ).toHaveLength(7);
    expect(
      await db.variant.count({ where: { articleModelId: model.id } }),
    ).toBe(1);
  });

  test("a rename cannot take a size, and its stock is left alone", async () => {
    const model = await createArticleModel(db);
    const first = await addVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      sizeType: "LETTER",
      sortOrder: 0,
      totalQty: 3,
    });
    const second = await addVariant(db, {
      articleModelId: model.id,
      sizeValue: "M",
      sizeType: "LETTER",
      sortOrder: 1,
      totalQty: 4,
    });
    if (first.status !== "created" || second.status !== "created") {
      throw new Error("setup");
    }

    const result = await updateVariant(db, {
      variantId: second.variantId,
      sizeValue: "S",
      sizeType: "LETTER",
      sortOrder: 1,
      totalQty: 9,
      previousTotal: 4,
    });

    expect(result).toMatchObject({ status: "size-taken", archived: false });
    expect(await stored(second.variantId)).toMatchObject({
      sizeValue: "M",
      totalQty: 4,
      availableQty: 4,
    });
  });

  test("a variant is archived and restored, never deleted", async () => {
    const variant = await createVariant(db, { sizeValue: "S" });

    expect(
      await setVariantArchived(db, { variantId: variant.id, archived: true }),
    ).toEqual({ status: "archived" });
    expect((await stored(variant.id)).archivedAt).toBeInstanceOf(Date);
    expect(
      await setVariantArchived(db, { variantId: variant.id, archived: true }),
    ).toEqual({ status: "already-archived" });
    expect(
      await setVariantArchived(db, { variantId: variant.id, archived: false }),
    ).toEqual({ status: "restored" });
    expect(
      await setVariantArchived(db, { variantId: variant.id, archived: false }),
    ).toEqual({ status: "already-active" });
    expect(
      await setVariantArchived(db, {
        variantId: randomUUID(),
        archived: true,
      }),
    ).toEqual({ status: "not-found" });
    expect(await db.variant.count()).toBe(1);
  });
});

describe("an admin quantity edit", () => {
  test("applies the difference to both quantities", async () => {
    const variant = await createVariant(db, {
      totalQty: 5,
      availableQty: 3,
    });

    expect(await changeTotal(variant.id, 5, 8)).toEqual({ status: "updated" });

    expect(await stored(variant.id)).toMatchObject({
      totalQty: 8,
      availableQty: 6,
    });
  });

  test("a form opened before a reservation keeps the reservation", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, {
      totalQty: 8,
      availableQty: 8,
    });
    // The form was loaded when there were 8 of each.
    await book(coach.id, variant.id, 3);

    // The admin changes nothing about the total.
    expect(await changeTotal(variant.id, 8, 8)).toEqual({ status: "updated" });
    expect(await stored(variant.id)).toMatchObject({
      totalQty: 8,
      availableQty: 5,
    });

    // And raising it keeps both the reservation and the added items.
    expect(await changeTotal(variant.id, 8, 11)).toEqual({ status: "updated" });
    expect(await stored(variant.id)).toMatchObject({
      totalQty: 11,
      availableQty: 8,
    });
    expect(await quantityOut(variant.id)).toBe(3);
  });

  test("is refused when available would drop below zero", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, {
      totalQty: 5,
      availableQty: 5,
    });
    await book(coach.id, variant.id, 3);

    expect(await changeTotal(variant.id, 5, 2)).toEqual({
      status: "not-enough-available",
      outQty: 3,
    });
    expect(await stored(variant.id)).toMatchObject({
      totalQty: 5,
      availableQty: 2,
    });

    // Down to what is out is allowed.
    expect(await changeTotal(variant.id, 5, 3)).toEqual({ status: "updated" });
    expect(await stored(variant.id)).toMatchObject({
      totalQty: 3,
      availableQty: 0,
    });
  });

  test("answers not-found for an unknown variant", async () => {
    expect(
      await updateVariant(db, {
        variantId: randomUUID(),
        sizeValue: "CUSTOM",
        sizeType: "CUSTOM",
        sortOrder: 0,
        totalQty: 4,
        previousTotal: 3,
      }),
    ).toEqual({ status: "not-found" });
  });
});

describe("quantity edits at the same moment as other stock changes", () => {
  // Two hundred milliseconds between the smallest and largest run would hide a
  // lost update; the test is about what PostgreSQL serializes.
  test("bookings and quantity edits all count", async () => {
    for (let round = 0; round < 3; round += 1) {
      const coach = await createCoach(db);
      const variant = await createVariant(db, {
        totalQty: 100,
        availableQty: 100,
      });
      const fields = await variantFields(variant.id);

      const edits = Array.from({ length: 10 }, () =>
        updateVariant(db, {
          ...fields,
          previousTotal: 100,
          totalQty: 101,
        }),
      );
      const bookings = Array.from({ length: 10 }, () =>
        book(coach.id, variant.id, 1),
      );
      const results = await Promise.all([...edits, ...bookings]);

      expect(
        results
          .slice(0, edits.length)
          .every((r) => "status" in r && r.status === "updated"),
      ).toBe(true);
      expect((await stored(variant.id)).totalQty).toBe(110);
      expect((await stored(variant.id)).availableQty).toBe(100);
      expect(await quantityOut(variant.id)).toBe(10);
      expect(
        (await stored(variant.id)).totalQty -
          (await stored(variant.id)).availableQty,
      ).toBe(10);
    }
  }, 30_000);

  test("a return and a quantity edit both count", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, {
      totalQty: 20,
      availableQty: 20,
    });
    const booking = await book(coach.id, variant.id, 10);

    const [edited] = await Promise.all([
      changeTotal(variant.id, 20, 25),
      recordReturn({
        userId: coach.id,
        reservationId: booking.reservationId,
        lineId: booking.lineId,
        variantId: variant.id,
        returnedQty: 7,
        missingQty: 3,
      }),
    ]);

    expect(edited).toEqual({ status: "updated" });
    // 20 owned, 3 missing, then 5 added by the admin.
    expect(await stored(variant.id)).toMatchObject({
      totalQty: 22,
      availableQty: 22,
    });
    expect(await quantityOut(variant.id)).toBe(0);
  }, 30_000);
});

describe("the admin models pages", () => {
  test("reads two archived models at a time without a duplicate", async () => {
    const token = randomUUID().slice(0, 8);
    const archived: string[] = [];
    for (const name of ["D", "B", "A", "C"]) {
      const result = await addModel(db, {
        name: `${name} ${token}`,
        category: startingCategoryIds.TOP,
      });
      if (result.status !== "created") {
        throw new Error(result.status);
      }
      await setModelArchived(db, {
        articleModelId: result.articleModelId,
        archived: true,
      });
      archived.push(result.articleModelId);
    }
    // An active model with the same token must stay out of this list.
    const active = await addModel(db, {
      name: `Active ${token}`,
      category: startingCategoryIds.BOTTOM,
    });

    const filters = parseModelFilters({ q: token, state: "archived" });
    const first = await readModelPages(db, filters, 1, null, 2);
    expect(first.items.map(({ name }) => name)).toEqual([
      `A ${token}`,
      `B ${token}`,
    ]);
    const cursor = decodePageCursor(first.nextCursor, 1);
    expect(cursor).not.toBeNull();

    const second = await readModelPages(db, filters, 1, cursor, 2);
    expect(second.items.map(({ name }) => name)).toEqual([
      `C ${token}`,
      `D ${token}`,
    ]);
    const downloaded = [...first.items, ...second.items].map(({ id }) => id);
    expect(new Set(downloaded).size).toBe(downloaded.length);
    expect(downloaded).not.toContain(
      active.status === "created" ? active.articleModelId : "",
    );
    expect(downloaded.sort()).toEqual([...archived].sort());

    const tops = await readModelPages(
      db,
      parseModelFilters({
        q: token,
        category: startingCategoryIds.BOTTOM,
        state: "archived",
      }),
    );
    expect(tops.items).toEqual([]);
  });

  test("ignores an old or unknown category value, and reads a category id", async () => {
    // A shared link may carry the old enum value (`?category=TOP`): the list
    // still opens, unfiltered (docs/DECISIONS.md, 067).
    expect(parseModelFilters({ category: "TOP" }).category).toBeNull();
    expect(parseModelFilters({ category: "not-an-id" }).category).toBeNull();
    expect(
      parseModelFilters({ category: startingCategoryIds.BOTTOM }).category,
    ).toBe(startingCategoryIds.BOTTOM);

    const token = randomUUID().slice(0, 8);
    const bottom = await addModel(db, {
      name: `Bas ${token}`,
      category: startingCategoryIds.BOTTOM,
    });
    await addModel(db, {
      name: `Haut ${token}`,
      category: startingCategoryIds.TOP,
    });

    const page = await readModelPages(
      db,
      parseModelFilters({
        q: token,
        category: startingCategoryIds.BOTTOM,
        state: "all",
      }),
    );
    expect(page.items.map(({ id }) => id)).toEqual(
      bottom.status === "created" ? [bottom.articleModelId] : [],
    );
  });

  test("reads active models by default and every state on request", async () => {
    const token = randomUUID().slice(0, 8);
    const active = await addModel(db, {
      name: `Actif ${token}`,
      category: startingCategoryIds.TOP,
    });
    const archived = await addModel(db, {
      name: `Archivé ${token}`,
      category: startingCategoryIds.TOP,
    });
    if (active.status !== "created" || archived.status !== "created") {
      throw new Error("setup");
    }
    await setModelArchived(db, {
      articleModelId: archived.articleModelId,
      archived: true,
    });

    const byDefault = await readModelPages(db, parseModelFilters({ q: token }));
    expect(byDefault.items.map(({ id }) => id)).toEqual([
      active.articleModelId,
    ]);

    const all = await readModelPages(
      db,
      parseModelFilters({ q: token, state: "all" }),
    );
    expect(all.items.map(({ id }) => id).sort()).toEqual(
      [active.articleModelId, archived.articleModelId].sort(),
    );
  });

  test("reads each model's active sizes and their stock in one page", async () => {
    const token = randomUUID().slice(0, 8);
    const model = await createArticleModel(db, {
      name: `Stock ${token}`,
      category: "TOP",
    });
    const first = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      totalQty: 5,
      availableQty: 3,
    });
    expect(first.availableQty).toBe(3);
    await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "M",
      totalQty: 2,
      availableQty: 2,
    });
    // An archived size is no longer offered: it leaves every number below.
    const gone = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "L",
      totalQty: 9,
      availableQty: 9,
    });
    await setVariantArchived(db, { variantId: gone.id, archived: true });

    const page = await readModelPages(db, parseModelFilters({ q: token }));

    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: model.id,
      variantCount: 2,
      totalQty: 7,
      availableQty: 5,
    });
    expect(first.totalQty).toBe(5);
  });
});
