// Counting stock per colour (docs/DECISIONS.md, 079): what the database
// refuses, what the code enforces on top, and the label every screen derives.
// The unique index is written by hand with NULLS NOT DISTINCT, which
// `prisma migrate diff` does not see, so these tests are what notices a
// missing or wrong one.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { readBasketAvailability } from "@/lib/basket/basket-availability";
import {
  addVariant,
  editModel,
  findModel,
  setVariantArchived,
  updateVariant,
} from "@/lib/catalogue/catalogue";
import { readCatalogueModel } from "@/lib/catalogue/catalogue-browse";
import { startingColourIds } from "@/lib/catalogue/colors";
import { db } from "@/lib/core/db";
import { readAdminReservation } from "@/lib/reservations/admin-reservations";
import { confirmBasket } from "@/lib/reservations/confirmation";
import { listMyReservations } from "@/lib/reservations/my-reservations";
import { parseLossFilters, readLossesPages } from "@/lib/reservations/returns";
import {
  createArticleModel,
  createCoach,
  createTeam,
  createVariant,
} from "../../../tests/support/article-records";
import { refusalOf } from "../../../tests/support/database-refusal";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

const { RED, BLUE, GREEN } = startingColourIds;
const taken = "23505 ArticleVariant_articleModelId_sizeValue_colourId_key";

const insertVariant = (
  articleModelId: string,
  sizeValue: string,
  colourId: string | null,
) =>
  refusalOf(
    () => db.$executeRaw`
      INSERT INTO "ArticleVariant" ("id", "articleModelId", "colourId", "sizeValue",
        "sizeType", "sortOrder", "totalQty", "availableQty", "updatedAt")
      VALUES (${randomUUID()}, ${articleModelId}, ${colourId}, ${sizeValue},
        'LETTER'::"SizeType", 0, 3, 3, now())`,
  );

describe("the database", () => {
  test("an article counts per size only, and a variant has no colour, by default", async () => {
    const model = await createArticleModel(db);
    const variant = await createVariant(db, { articleModelId: model.id });

    expect(model.stockByColour).toBe(false);
    expect(variant.colourId).toBeNull();
  });

  test("a size is shared only by variants of different colours", async () => {
    const model = await createArticleModel(db, { stockByColour: true });

    expect(await insertVariant(model.id, "S", RED)).toBe("accepted");
    expect(await insertVariant(model.id, "S", BLUE)).toBe("accepted");
    expect(await insertVariant(model.id, "S", RED)).toBe(taken);
    expect(await insertVariant(model.id, "M", RED)).toBe("accepted");
  });

  test("two colourless variants of one size are still refused", async () => {
    const model = await createArticleModel(db);

    expect(await insertVariant(model.id, "S", null)).toBe("accepted");
    expect(await insertVariant(model.id, "S", null)).toBe(taken);
    // A colourless variant does not meet a coloured one.
    expect(await insertVariant(model.id, "S", RED)).toBe("accepted");
  });

  test("a colour that a variant uses cannot be deleted", async () => {
    const model = await createArticleModel(db, { stockByColour: true });
    await insertVariant(model.id, "S", GREEN);

    expect(
      await refusalOf(
        () => db.$executeRaw`DELETE FROM "Colour" WHERE "id" = ${GREEN}`,
      ),
    ).toBe("23001 ArticleVariant_colourId_fkey");
    await db.$executeRaw`DELETE FROM "ArticleVariant" WHERE "colourId" = ${GREEN}`;
    expect(
      await refusalOf(
        () => db.$executeRaw`DELETE FROM "Colour" WHERE "id" = ${GREEN}`,
      ),
    ).toBe("accepted");
  });

  test("a variant points at a colour that exists", async () => {
    const model = await createArticleModel(db, { stockByColour: true });

    expect(await insertVariant(model.id, "S", randomUUID())).toBe(
      "23503 ArticleVariant_colourId_fkey",
    );
  });
});

describe("what the code enforces", () => {
  const sizeOf = (articleModelId: string, colourId?: string | null) => ({
    articleModelId,
    sizeValue: "S",
    sizeType: "LETTER" as const,
    sortOrder: 0,
    totalQty: 3,
    colourId,
  });

  test("an article that counts by colour asks for one of its colours", async () => {
    const model = await createArticleModel(db, {
      stockByColour: true,
      colours: ["RED", "BLUE"],
    });

    expect(await addVariant(db, sizeOf(model.id))).toEqual({
      status: "colour-required",
    });
    expect(await addVariant(db, sizeOf(model.id, GREEN))).toEqual({
      status: "colour-not-of-article",
    });
    expect((await addVariant(db, sizeOf(model.id, RED))).status).toBe(
      "created",
    );
    expect((await addVariant(db, sizeOf(model.id, BLUE))).status).toBe(
      "created",
    );
    expect(await addVariant(db, sizeOf(model.id, RED))).toMatchObject({
      status: "size-taken",
      label: "S · Rouge",
    });
    expect(
      (await findModel(db, model.id))?.variants.map(({ label }) => label),
    ).toEqual(["S · Bleu", "S · Rouge"]);
  });

  test("an article that counts per size only refuses a colour", async () => {
    const model = await createArticleModel(db, { colours: ["RED"] });

    expect(await addVariant(db, sizeOf(model.id, RED))).toEqual({
      status: "colour-not-allowed",
    });
    expect((await addVariant(db, sizeOf(model.id))).status).toBe("created");
    expect(await addVariant(db, sizeOf(model.id))).toMatchObject({
      status: "size-taken",
      label: "S",
    });
  });

  test("a size change keeps the colour and meets only the same colour", async () => {
    const model = await createArticleModel(db, {
      stockByColour: true,
      colours: ["RED", "BLUE"],
    });
    const red = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      colour: "RED",
    });
    await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "M",
      colour: "BLUE",
    });
    const change = (sizeValue: string) =>
      updateVariant(db, {
        variantId: red.id,
        sizeValue,
        sizeType: "LETTER",
        sortOrder: 0,
        totalQty: 3,
        previousTotal: 3,
      });

    // M exists, but in blue: red may take it.
    expect(await change("M")).toEqual({ status: "updated" });
    expect(
      (await db.variant.findUniqueOrThrow({ where: { id: red.id } })).colourId,
    ).toBe(RED);
    await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "L",
      colour: "RED",
    });
    expect(await change("L")).toMatchObject({ status: "size-taken" });
  });

  test("an archived variant without a colour is restored only with one", async () => {
    const model = await createArticleModel(db, {
      stockByColour: true,
      colours: ["RED"],
    });
    const old = await createVariant(db, { articleModelId: model.id });
    await db.variant.update({
      where: { id: old.id },
      data: { archivedAt: new Date() },
    });

    expect(
      await setVariantArchived(db, { variantId: old.id, archived: false }),
    ).toEqual({ status: "colour-required" });
    expect(
      (await db.variant.findUniqueOrThrow({ where: { id: old.id } }))
        .archivedAt,
    ).not.toBeNull();

    await db.variant.update({ where: { id: old.id }, data: { colourId: RED } });
    expect(
      await setVariantArchived(db, { variantId: old.id, archived: false }),
    ).toEqual({ status: "restored" });
  });

  test("a colour a variant uses stays one of the article's", async () => {
    const model = await createArticleModel(db, {
      stockByColour: true,
      colours: ["RED", "BLUE"],
    });
    const archived = await createVariant(db, {
      articleModelId: model.id,
      colour: "BLUE",
    });
    await db.variant.update({
      where: { id: archived.id },
      data: { archivedAt: new Date() },
    });
    const edit = (colors: string[]) =>
      editModel(db, {
        articleModelId: model.id,
        name: "Chouchou",
        category: model.categoryId,
        colors,
      });

    // The archived variant counts: it keeps its history.
    expect(await edit([RED])).toEqual({ status: "colour-in-use" });
    expect(await edit([RED, BLUE, GREEN])).toEqual({ status: "updated" });
  });
});

describe("the label on every screen that names a variant", () => {
  async function colouredBasket() {
    const model = await createArticleModel(db, {
      name: "Chouchou",
      stockByColour: true,
      colours: ["RED", "BLUE"],
    });
    const red = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "10",
      colour: "RED",
      totalQty: 4,
    });
    const blue = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "10",
      colour: "BLUE",
      totalQty: 4,
    });
    const plain = await createVariant(db, {
      articleModelId: (
        await createArticleModel(db, { name: "Short", colours: ["RED"] })
      ).id,
      sizeValue: "10",
      totalQty: 4,
    });
    const none = await createVariant(db, {
      articleModelId: (
        await createArticleModel(db, {
          name: "Ruban",
          stockByColour: true,
          colours: ["BLUE"],
        })
      ).id,
      sizeType: "NONE",
      colour: "BLUE",
      totalQty: 4,
    });
    return { model, red, blue, plain, none };
  }

  test("the catalogue and the basket", async () => {
    const { model, red, blue, plain, none } = await colouredBasket();

    const read = await readCatalogueModel(db, model.id);
    expect(read?.variants.map(({ label }) => label).sort()).toEqual([
      "10 ans · Bleu",
      "10 ans · Rouge",
    ]);

    const lines = await readBasketAvailability(db, [
      red.id,
      blue.id,
      plain.id,
      none.id,
    ]);
    expect(lines.map(({ label }) => label)).toEqual([
      "10 ans · Rouge",
      "10 ans · Bleu",
      "10 ans",
      "Bleu",
    ]);
  });

  test("the confirmation, the reservations, the handout and the losses", async () => {
    const { red, plain, none } = await colouredBasket();
    const now = Date.now();
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(now - 60_000),
        closesAt: new Date(now + 60_000),
      },
    });
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: "Équipe d'exemple",
      coachIds: [coach.id],
    });

    const outcome = await db.$transaction((tx) =>
      confirmBasket(tx, {
        coachId: coach.id,
        teamId: team.id,
        submissionId: randomUUID(),
        lines: [
          { variantId: red.id, quantity: 1 },
          { variantId: plain.id, quantity: 1 },
          { variantId: none.id, quantity: 1 },
        ],
      }),
    );
    if (outcome.status !== "booked") {
      throw new Error(outcome.status);
    }
    expect(
      outcome.lines.flatMap((line) => ("label" in line ? [line.label] : [])),
    ).toHaveLength(3);
    expect(
      outcome.lines
        .flatMap((line) => ("label" in line ? [line.label] : []))
        .sort(),
    ).toEqual(["10 ans", "10 ans · Rouge", "Bleu"]);

    const mine = await listMyReservations(db, { coachId: coach.id });
    expect(mine[0]?.lines.map(({ label }) => label).sort()).toEqual([
      "10 ans",
      "10 ans · Rouge",
      "Bleu",
    ]);
    const handout = await readAdminReservation(db, outcome.reservationId);
    expect(handout?.lines.map(({ label }) => label).sort()).toEqual([
      "10 ans",
      "10 ans · Rouge",
      "Bleu",
    ]);

    // A renamed colour shows at once: the label is never stored.
    await db.colour.update({ where: { id: RED }, data: { name: "Rouge vif" } });
    expect(
      (await listMyReservations(db, { coachId: coach.id }))[0]?.lines.map(
        ({ label }) => label,
      ),
    ).toContain("10 ans · Rouge vif");

    // Returned short: the loss names the colour.
    const admin = await createCoach(db);
    await db.reservation.update({
      where: { id: outcome.reservationId },
      data: {
        status: "RETURNED",
        checkedOutAt: new Date(),
        checkedOutById: admin.id,
        returnedAt: new Date(),
        returnedById: admin.id,
      },
    });
    await db.reservationLine.updateMany({
      where: { reservationId: outcome.reservationId },
      data: { returnedQty: 0 },
    });
    const losses = await readLossesPages(db, parseLossFilters({}));
    expect(losses.items.map(({ label }) => label).sort()).toEqual([
      "10 ans",
      "10 ans · Rouge vif",
      "Bleu",
    ]);
  });
});
