// Counting an article's stock per colour, or no longer (docs/DECISIONS.md,
// 080): the conversion is one transaction that locks the article row, refuses
// while anything is reserved or checked out, archives the old variants and
// keeps what past reservations show.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import {
  addVariant,
  editModel,
  lockModel,
  setVariantArchived,
} from "@/lib/catalogue/catalogue";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { startingColourIds } from "@/lib/catalogue/colors";
import {
  readStockSizes,
  type StockLine,
  setStockByColour,
} from "@/lib/catalogue/stock-by-colour";
import { db } from "@/lib/core/db";
import { confirmBasket } from "@/lib/reservations/confirmation";
import { listMyReservations } from "@/lib/reservations/my-reservations";
import {
  createArticleModel,
  createCoach,
  createReservation,
  createTeam,
  createVariant,
} from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

const { RED, BLUE, GREEN } = startingColourIds;

// An article with two colours and two sizes, counted per size.
async function plainArticle() {
  const model = await createArticleModel(db, { colours: ["RED", "BLUE"] });
  const small = await createVariant(db, {
    articleModelId: model.id,
    sizeValue: "S",
    sortOrder: 1,
    totalQty: 4,
  });
  const medium = await createVariant(db, {
    articleModelId: model.id,
    sizeValue: "M",
    sortOrder: 2,
    totalQty: 6,
  });
  return { model, small, medium };
}

const size = (sizeValue: string, colourId: string | null, totalQty: number) =>
  ({ sizeType: "LETTER", sizeValue, colourId, totalQty }) satisfies StockLine;

const fullGrid = [
  size("S", RED, 2),
  size("S", BLUE, 2),
  size("M", RED, 5),
  size("M", BLUE, 1),
];

const turnOn = (articleModelId: string, lines: StockLine[] = fullGrid) =>
  setStockByColour(db, { articleModelId, enabled: true, lines });

const turnOff = (articleModelId: string, lines: StockLine[]) =>
  setStockByColour(db, { articleModelId, enabled: false, lines });

const variantsOf = (articleModelId: string) =>
  db.variant.findMany({
    where: { articleModelId },
    orderBy: [{ sizeValue: "asc" }, { colourId: "asc" }],
  });

const flagOf = async (id: string) =>
  (await db.articleModel.findUniqueOrThrow({ where: { id } })).stockByColour;

describe("turning the count by colour on", () => {
  test("archives the old sizes and creates one variant per size and colour", async () => {
    const { model, small, medium } = await plainArticle();

    expect(await turnOn(model.id)).toEqual({
      status: "converted",
      stockByColour: true,
    });

    expect(await flagOf(model.id)).toBe(true);
    const archived = await db.variant.findMany({
      where: { articleModelId: model.id, archivedAt: { not: null } },
    });
    expect(archived.map(({ id }) => id).sort()).toEqual(
      [small.id, medium.id].sort(),
    );
    // The old variants keep their stock and their colourless identity.
    expect(archived.map(({ colourId }) => colourId)).toEqual([null, null]);
    const active = await db.variant.findMany({
      where: { articleModelId: model.id, archivedAt: null },
    });
    expect(
      active
        .map((v) => [v.sizeValue, v.colourId, v.totalQty, v.availableQty])
        .sort(),
    ).toEqual(
      [
        ["S", RED, 2, 2],
        ["S", BLUE, 2, 2],
        ["M", RED, 5, 5],
        ["M", BLUE, 1, 1],
      ].sort(),
    );
    // Each keeps the place of its size in the list.
    expect(
      active
        .filter(({ sizeValue }) => sizeValue === "M")
        .map((v) => v.sortOrder),
    ).toEqual([2, 2]);
  });

  test("a colour with no quantity is a line of zero, and a size may be left in one colour only", async () => {
    const { model } = await plainArticle();

    expect(
      await turnOn(model.id, [size("S", RED, 4), size("M", BLUE, 6)]),
    ).toMatchObject({ status: "converted" });

    expect(
      await db.variant.count({
        where: { articleModelId: model.id, archivedAt: null },
      }),
    ).toBe(2);
  });

  test("is refused while something is reserved, and nothing changes", async () => {
    const { model, small } = await plainArticle();
    const coach = await createCoach(db);
    await createReservation(db, coach.id, {
      lines: [{ variantId: small.id, quantity: 1 }],
    });
    const before = await variantsOf(model.id);

    expect(await turnOn(model.id)).toEqual({ status: "stock-out", outQty: 1 });

    expect(await variantsOf(model.id)).toEqual(before);
    expect(await flagOf(model.id)).toBe(false);
  });

  test("is refused without a colour on the article, with a deactivated colour or with another article's colour", async () => {
    const { model } = await plainArticle();
    const bare = await createArticleModel(db, { name: "Sans couleur" });
    await createVariant(db, { articleModelId: bare.id, sizeValue: "S" });

    expect(await turnOn(bare.id, [size("S", RED, 1)])).toEqual({
      status: "no-colour",
    });
    expect(
      await turnOn(model.id, [...fullGrid.slice(0, 3), size("M", GREEN, 1)]),
    ).toEqual({ status: "colour-not-of-article" });

    await db.colour.update({
      where: { id: BLUE },
      data: { deactivatedAt: new Date() },
    });
    expect(await turnOn(model.id)).toEqual({ status: "color-unavailable" });

    expect(await flagOf(model.id)).toBe(false);
    expect(
      await db.variant.count({
        where: { articleModelId: model.id, archivedAt: { not: null } },
      }),
    ).toBe(0);
  });

  test("is refused when the form no longer matches the sizes", async () => {
    const { model } = await plainArticle();

    // A size is missing, then another is invented.
    expect(await turnOn(model.id, [size("S", RED, 1)])).toEqual({
      status: "sizes-changed",
    });
    expect(await turnOn(model.id, [...fullGrid, size("L", RED, 1)])).toEqual({
      status: "sizes-changed",
    });
    expect(await flagOf(model.id)).toBe(false);
  });

  test("is refused when the article is already counted by colour, archived or unknown", async () => {
    const { model } = await plainArticle();
    await turnOn(model.id);

    expect(await turnOn(model.id)).toEqual({ status: "already-set" });
    expect(await turnOn(randomUUID())).toEqual({ status: "not-found" });

    const archived = await createArticleModel(db, { name: "Archivé" });
    await db.articleModel.update({
      where: { id: archived.id },
      data: { archivedAt: new Date() },
    });
    expect(await turnOn(archived.id, [])).toEqual({ status: "model-archived" });
  });

  test("an article without a size turns on with nothing to count", async () => {
    const model = await createArticleModel(db, { colours: ["RED"] });

    expect(await turnOn(model.id, [])).toMatchObject({ status: "converted" });
    expect(await flagOf(model.id)).toBe(true);
  });

  test("the old sizes cannot be restored, and a new size needs a colour of the article", async () => {
    const { model, small } = await plainArticle();
    await turnOn(model.id);

    expect(
      await setVariantArchived(db, { variantId: small.id, archived: false }),
    ).toEqual({ status: "colour-required" });

    const input = {
      articleModelId: model.id,
      sizeValue: "L",
      sizeType: "LETTER" as const,
      sortOrder: 3,
      totalQty: 2,
    };
    expect(await addVariant(db, input)).toEqual({ status: "colour-required" });
    expect(await addVariant(db, { ...input, colourId: GREEN })).toEqual({
      status: "colour-not-of-article",
    });
    expect(await addVariant(db, { ...input, colourId: RED })).toMatchObject({
      status: "created",
    });

    // A colour deactivated since is not newly chosen.
    await db.colour.update({
      where: { id: BLUE },
      data: { deactivatedAt: new Date() },
    });
    expect(await addVariant(db, { ...input, colourId: BLUE })).toEqual({
      status: "color-unavailable",
    });
  });

  test("a colour an active size counts in cannot be removed from the article", async () => {
    const { model } = await plainArticle();
    await turnOn(model.id);
    const edit = (colors: string[]) =>
      editModel(db, {
        articleModelId: model.id,
        name: "Short d'exemple",
        category: startingCategoryIds.BOTTOM,
        colors,
      });

    expect(await edit([RED])).toEqual({ status: "colour-in-use" });
    expect(await edit([RED, BLUE])).toEqual({ status: "updated" });
  });
});

describe("turning the count by colour off", () => {
  test("restores the old sizes with the quantities given and archives the colours", async () => {
    const { model, small, medium } = await plainArticle();
    await turnOn(model.id);

    expect(
      await turnOff(model.id, [size("S", null, 7), size("M", null, 3)]),
    ).toEqual({ status: "converted", stockByColour: false });

    expect(await flagOf(model.id)).toBe(false);
    const active = await db.variant.findMany({
      where: { articleModelId: model.id, archivedAt: null },
    });
    // The first colourless variants come back: past reservations keep pointing
    // at the same rows.
    expect(
      active.map((v) => [v.id, v.colourId, v.totalQty, v.availableQty]).sort(),
    ).toEqual(
      [
        [small.id, null, 7, 7],
        [medium.id, null, 3, 3],
      ].sort(),
    );
    expect(
      await db.variant.count({
        where: {
          articleModelId: model.id,
          colourId: { not: null },
          archivedAt: null,
        },
      }),
    ).toBe(0);
    expect(
      await db.variant.count({
        where: { articleModelId: model.id, colourId: { not: null } },
      }),
    ).toBe(4);
  });

  test("counts again by colour from the variants it archived", async () => {
    const { model } = await plainArticle();
    await turnOn(model.id);
    await turnOff(model.id, [size("S", null, 7), size("M", null, 3)]);

    expect(
      await turnOn(model.id, [
        size("S", RED, 1),
        size("S", BLUE, 6),
        size("M", RED, 3),
        size("M", BLUE, 0),
      ]),
    ).toMatchObject({ status: "converted" });

    const active = await db.variant.findMany({
      where: { articleModelId: model.id, archivedAt: null },
    });
    expect(
      active
        .map((v) => [v.sizeValue, v.colourId, v.totalQty, v.availableQty])
        .sort(),
    ).toEqual(
      [
        ["S", RED, 1, 1],
        ["S", BLUE, 6, 6],
        ["M", RED, 3, 3],
        ["M", BLUE, 0, 0],
      ].sort(),
    );
    // One variant per size and colour, ever: the index is never in the way.
    expect(
      await db.variant.count({ where: { articleModelId: model.id } }),
    ).toBe(6);
  });

  test("is refused while something is reserved", async () => {
    const { model } = await plainArticle();
    await turnOn(model.id);
    const red = await db.variant.findFirstOrThrow({
      where: { articleModelId: model.id, colourId: RED, sizeValue: "M" },
    });
    const coach = await createCoach(db);
    await createReservation(db, coach.id, {
      lines: [{ variantId: red.id, quantity: 2 }],
    });

    expect(
      await turnOff(model.id, [size("S", null, 1), size("M", null, 1)]),
    ).toEqual({ status: "stock-out", outQty: 2 });

    expect(await flagOf(model.id)).toBe(true);
  });

  test("a variant of an earlier period with pieces still out keeps them", async () => {
    const { model, small } = await plainArticle();
    const coach = await createCoach(db);
    await createReservation(db, coach.id, {
      lines: [{ variantId: small.id, quantity: 3 }],
    });
    // The colourless size was archived with three pieces out, as an admin may.
    await db.variant.update({
      where: { id: small.id },
      data: { archivedAt: new Date() },
    });
    await db.variant.deleteMany({
      where: { articleModelId: model.id, sizeValue: "M" },
    });
    await db.articleModel.update({
      where: { id: model.id },
      data: { stockByColour: true },
    });
    const colourS = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      colour: "RED",
      totalQty: 2,
    });

    // Fewer pieces than are out: refused, and the colour is still active.
    expect(await turnOff(model.id, [size("S", null, 2)])).toEqual({
      status: "not-enough-available",
      outQty: 3,
    });
    expect(await flagOf(model.id)).toBe(true);
    expect(
      (await db.variant.findUniqueOrThrow({ where: { id: colourS.id } }))
        .archivedAt,
    ).toBeNull();

    expect(await turnOff(model.id, [size("S", null, 5)])).toMatchObject({
      status: "converted",
    });
    const back = await db.variant.findUniqueOrThrow({
      where: { id: small.id },
    });
    expect([back.totalQty, back.availableQty, back.archivedAt]).toEqual([
      5,
      2,
      null,
    ]);
  });
});

describe("past reservations", () => {
  test("still show the old lines after a conversion", async () => {
    const { model, small } = await plainArticle();
    const coach = await createCoach(db);
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: small.id, quantity: 1 }],
    });
    // Returned: nothing is out any more, the reservation is history.
    await db.variant.update({
      where: { id: small.id },
      data: { availableQty: { increment: 1 } },
    });
    await db.reservation.update({
      where: { id: reservation.id },
      data: {
        status: "RETURNED",
        checkedOutAt: new Date(),
        checkedOutById: coach.id,
        returnedAt: new Date(),
        returnedById: coach.id,
      },
    });

    expect(await turnOn(model.id)).toMatchObject({ status: "converted" });

    const mine = await listMyReservations(db, { coachId: coach.id });
    expect(mine[0]?.lines.map(({ label }) => label)).toEqual(["S"]);
  });
});

describe("readStockSizes", () => {
  test("merges the colours of a size and counts what is out", async () => {
    const { model } = await plainArticle();
    await turnOn(model.id);
    const red = await db.variant.findFirstOrThrow({
      where: { articleModelId: model.id, colourId: RED, sizeValue: "S" },
    });
    await db.variant.update({
      where: { id: red.id },
      data: { availableQty: 1 },
    });

    expect(await readStockSizes(db, model.id)).toEqual([
      {
        sizeType: "LETTER",
        sizeValue: "S",
        label: "S",
        totalQty: 4,
        outQty: 1,
      },
      {
        sizeType: "LETTER",
        sizeValue: "M",
        label: "M",
        totalQty: 6,
        outQty: 0,
      },
    ]);
  });
});

describe("a booking at the same moment", () => {
  async function openWindow() {
    const now = Date.now();
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(now - 60_000),
        closesAt: new Date(now + 60_000),
      },
    });
  }

  async function booking(variantId: string) {
    const coach = await createCoach(db);
    const team = await createTeam(db, { coachIds: [coach.id] });
    return {
      coachId: coach.id,
      teamId: team.id,
      submissionId: randomUUID(),
      lines: [{ variantId, quantity: 1 }],
    };
  }

  async function untilOneRequestWaits() {
    await expect
      .poll(async () => {
        const [row] = await db.$queryRaw<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        return row?.waiting;
      })
      .toBe(1);
  }

  test("a conversion that waits for a confirmation in flight sees what it booked", async () => {
    await openWindow();
    const { model, small } = await plainArticle();
    const request = await booking(small.id);
    let conversion: ReturnType<typeof turnOn> | undefined;

    const booked = await db.$transaction(async (tx) => {
      const outcome = await confirmBasket(tx, request);
      conversion = turnOn(model.id);
      await untilOneRequestWaits();
      return outcome;
    });
    const result = await conversion;

    expect(booked.status).toBe("booked");
    expect(result).toEqual({ status: "stock-out", outQty: 1 });
    expect(await flagOf(model.id)).toBe(false);
    const stock = await db.variant.findUniqueOrThrow({
      where: { id: small.id },
    });
    expect([stock.totalQty, stock.availableQty, stock.archivedAt]).toEqual([
      4,
      3,
      null,
    ]);
  });

  test("a confirmation that waits for a conversion in flight finds the old size archived", async () => {
    await openWindow();
    const { model, small } = await plainArticle();
    const request = await booking(small.id);
    let confirmation: ReturnType<typeof confirmBasket> | undefined;

    await db.$transaction(async (tx: Prisma.TransactionClient) => {
      // The conversion's own first step, held open.
      await lockModel(tx, model.id);
      await tx.variant.updateMany({
        where: { articleModelId: model.id },
        data: { archivedAt: new Date() },
      });
      confirmation = db.$transaction((other) => confirmBasket(other, request));
      await untilOneRequestWaits();
    });
    const outcome = await confirmation;

    expect(outcome?.status).toBe("nothing-booked");
    const stock = await db.variant.findUniqueOrThrow({
      where: { id: small.id },
    });
    expect(stock.availableQty).toBe(stock.totalQty);
  });

  test("whoever comes first, the stock stays consistent", async () => {
    await openWindow();
    for (let round = 0; round < 8; round += 1) {
      await emptyDatabase(db);
      await openWindow();
      const { model, small } = await plainArticle();
      const request = await booking(small.id);

      const [outcome, result] = await Promise.all([
        db.$transaction((tx) => confirmBasket(tx, request)),
        turnOn(model.id),
      ]);

      const reserved = await db.reservationLine.count({
        where: { variantId: small.id },
      });
      const stock = await db.variant.findUniqueOrThrow({
        where: { id: small.id },
      });
      if (result.status === "converted") {
        // The conversion came first: nothing was booked, the old size rests.
        expect(outcome.status).toBe("nothing-booked");
        expect(reserved).toBe(0);
        expect([stock.availableQty, stock.archivedAt === null]).toEqual([
          4,
          false,
        ]);
        expect(await flagOf(model.id)).toBe(true);
      } else {
        // The booking came first: the conversion saw it and changed nothing.
        expect(result).toEqual({ status: "stock-out", outQty: 1 });
        expect(outcome.status).toBe("booked");
        expect(reserved).toBe(1);
        expect([stock.availableQty, stock.archivedAt === null]).toEqual([
          3,
          true,
        ]);
        expect(await flagOf(model.id)).toBe(false);
      }
    }
  }, 60_000);
});
