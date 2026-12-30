// Every rule the database enforces on articles, tried with SQL that skips the
// app's validation. Each refusal names the constraint that stopped the write.
// `prisma migrate diff` does not see check constraints or expression indexes,
// so these tests are what notices a missing one.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { startingColourIds } from "@/lib/catalogue/colors";
import { sizeValues } from "@/lib/catalogue/sizes";
import { db } from "@/lib/core/db";
import {
  createArticleModel,
  createCoach,
  createReservation,
  createTeam,
  createVariant,
} from "../../../tests/support/article-records";
import { refusalOf } from "../../../tests/support/database-refusal";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

const insertModel = (name: string) =>
  refusalOf(
    () => db.$executeRaw`
      INSERT INTO "ArticleModel" ("id", "name", "categoryId", "updatedAt")
      VALUES (${randomUUID()}, ${name}, ${startingCategoryIds.TOP}, now())`,
  );

const insertVariant = (
  articleModelId: string,
  {
    sizeValue = "CUSTOM",
    sizeType = "CUSTOM",
    totalQty = 3,
    availableQty = 3,
  }: {
    sizeValue?: string | null;
    sizeType?: string;
    totalQty?: number;
    availableQty?: number;
  } = {},
) =>
  refusalOf(
    () => db.$executeRaw`
      INSERT INTO "ArticleVariant" ("id", "articleModelId", "sizeValue", "sizeType",
        "sortOrder", "totalQty", "availableQty", "updatedAt")
      VALUES (${randomUUID()}, ${articleModelId}, ${sizeValue}::text,
        ${sizeType}::"SizeType", 0, ${totalQty}, ${availableQty}, now())`,
  );

const insertReservation = async (
  coachId: string,
  {
    teamName = "Équipe d'exemple",
    submissionId = randomUUID() as string,
    confirmationResult = "{}" as string | null,
  } = {},
) => {
  // A valid team, whatever the reservation's stored name: the name check is
  // what this helper tries to break.
  const team = await createTeam(db, {
    name: `Équipe test ${randomUUID()}`,
  });
  return refusalOf(
    () => db.$executeRaw`
      INSERT INTO "Reservation" ("id", "coachId", "teamId", "teamName",
        "submissionId", "confirmationResult", "updatedAt")
      VALUES (${randomUUID()}, ${coachId}, ${team.id}, ${teamName},
        ${submissionId}::uuid, ${confirmationResult}::jsonb, now())`,
  );
};

const insertLine = (
  reservationId: string,
  variantId: string,
  { quantity = 2, returnedQty = null as number | null, removed = false } = {},
) =>
  refusalOf(
    () => db.$executeRaw`
      INSERT INTO "ReservationLine" ("id", "reservationId", "variantId",
        "quantity", "returnedQty", "removedAt")
      VALUES (${randomUUID()}, ${reservationId}, ${variantId},
        ${quantity}::int, ${returnedQty}::int,
        CASE WHEN ${removed}::boolean THEN now() END)`,
  );

async function booking() {
  const coach = await createCoach(db);
  const variant = await createVariant(db);
  const reservation = await createReservation(db, coach.id);
  return { coach, variant, reservation };
}

describe("stock: available stays between 0 and total", () => {
  const refused = "23514 ArticleVariant_stock_check";

  test.each([
    { totalQty: 3, availableQty: -1, expected: refused },
    { totalQty: 3, availableQty: 0, expected: "accepted" },
    { totalQty: 3, availableQty: 3, expected: "accepted" },
    { totalQty: 3, availableQty: 4, expected: refused },
    { totalQty: 0, availableQty: 0, expected: "accepted" },
    { totalQty: -1, availableQty: -1, expected: refused },
    { totalQty: -1, availableQty: 0, expected: refused },
  ])(
    "insert of $availableQty available out of $totalQty: $expected",
    async ({ totalQty, availableQty, expected }) => {
      const model = await createArticleModel(db);

      expect(await insertVariant(model.id, { totalQty, availableQty })).toBe(
        expected,
      );
    },
  );

  test.each([
    { totalQty: 3, availableQty: -1, expected: refused },
    { totalQty: 3, availableQty: 0, expected: "accepted" },
    { totalQty: 3, availableQty: 4, expected: refused },
    { totalQty: 2, availableQty: 3, expected: refused },
    { totalQty: 0, availableQty: 0, expected: "accepted" },
    { totalQty: -1, availableQty: -1, expected: refused },
  ])(
    "update to $availableQty available out of $totalQty: $expected",
    async ({ totalQty, availableQty, expected }) => {
      const { id } = await createVariant(db);

      expect(
        await refusalOf(
          () => db.$executeRaw`
            UPDATE "ArticleVariant"
            SET "totalQty" = ${totalQty}, "availableQty" = ${availableQty}
            WHERE "id" = ${id}`,
        ),
      ).toBe(expected);
    },
  );

  test("a refused write leaves the stock as it was", async () => {
    const { id } = await createVariant(db);

    await refusalOf(
      () => db.$executeRaw`
        UPDATE "ArticleVariant" SET "availableQty" = "availableQty" - 4
        WHERE "id" = ${id}`,
    );

    expect(await db.variant.findUnique({ where: { id } })).toMatchObject({
      totalQty: 3,
      availableQty: 3,
    });
  });
});

describe("names are never blank", () => {
  const blank = [
    ["nothing", ""],
    ["a space", " "],
    ["a tab and a line break", "\t\n"],
    ["a no-break space", " "],
    ["narrow no-break spaces", "  "],
    ["an ideographic space", "　"],
  ] as const;

  test.each(blank)("an article name of %s is refused", async (_, name) => {
    const { id } = await createArticleModel(db);
    const refused = "23514 ArticleModel_name_check";

    expect(await insertModel(name)).toBe(refused);
    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "ArticleModel" SET "name" = ${name} WHERE "id" = ${id}`,
      ),
    ).toBe(refused);
  });

  test.each(blank)("a team name of %s is refused", async (_, teamName) => {
    const { coach, reservation } = await booking();
    const refused = "23514 Reservation_teamName_check";

    expect(await insertReservation(coach.id, { teamName })).toBe(refused);
    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "Reservation" SET "teamName" = ${teamName}
          WHERE "id" = ${reservation.id}`,
      ),
    ).toBe(refused);
  });

  test("one visible character is enough", async () => {
    const coach = await createCoach(db);

    expect(await insertModel("É")).toBe("accepted");
    expect(await insertReservation(coach.id, { teamName: "A" })).toBe(
      "accepted",
    );
  });
});

describe("a variant size comes from the fixed list of its type", () => {
  const refused = "23514 ArticleVariant_size_check";

  test("every value of every list is accepted", async () => {
    for (const sizeType of Object.keys(
      sizeValues,
    ) as (keyof typeof sizeValues)[]) {
      for (const sizeValue of sizeValues[sizeType]) {
        const model = await createArticleModel(db);

        expect(
          await insertVariant(model.id, { sizeType, sizeValue }),
          `${sizeType} ${sizeValue}`,
        ).toBe("accepted");
      }
    }
  });

  test.each([
    ["AGE", "7 ans"],
    ["AGE", "S"],
    ["AGE", "1"],
    ["AGE", "17"],
    ["AGE", "07"],
    ["LETTER", "XXL"],
    ["LETTER", "7"],
    ["NUMBER", "31"],
    ["NUMBER", "33"],
    ["NUMBER", "52"],
    ["NUMBER", "S"],
    ["ONE_SIZE", "TU"],
    ["ONE_SIZE", "ADULT "],
    ["CUSTOM", "SUR_MESURE"],
    ["CUSTOM", "7"],
    ["NONE", "CUSTOM"],
    ["AGE", "9-11"],
  ] as const)("%s with %j is refused", async (sizeType, sizeValue) => {
    const model = await createArticleModel(db);

    expect(await insertVariant(model.id, { sizeType, sizeValue })).toBe(
      refused,
    );
  });

  test("an update cannot leave the list either", async () => {
    const variant = await createVariant(db, {
      sizeType: "AGE",
      sizeValue: "7",
    });

    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "ArticleVariant" SET "sizeValue" = ${"7 ans"} WHERE "id" = ${variant.id}`,
      ),
    ).toBe(refused);
    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "ArticleVariant" SET "sizeType" = 'LETTER' WHERE "id" = ${variant.id}`,
      ),
    ).toBe(refused);
  });

  test("a variant without a value is refused, whatever its type", async () => {
    const model = await createArticleModel(db);

    for (const sizeType of Object.keys(sizeValues)) {
      expect(await insertVariant(model.id, { sizeType, sizeValue: null })).toBe(
        "23502 sizeValue",
      );
    }
  });

  test("the removed COLOR type is refused", async () => {
    const model = await createArticleModel(db);

    expect(
      await insertVariant(model.id, { sizeType: "COLOR", sizeValue: "7" }),
    ).toBe("22P02");
  });
});

describe("one variant size per model", () => {
  const taken = "23505 ArticleVariant_articleModelId_sizeValue_colourId_key";

  test("the same value twice is refused", async () => {
    const model = await createArticleModel(db);

    expect(
      await insertVariant(model.id, { sizeType: "LETTER", sizeValue: "S" }),
    ).toBe("accepted");
    expect(
      await insertVariant(model.id, { sizeType: "LETTER", sizeValue: "S" }),
    ).toBe(taken);
  });

  test("another model can use the same size", async () => {
    const first = await createArticleModel(db);
    const second = await createArticleModel(db);

    expect(
      await insertVariant(first.id, { sizeType: "LETTER", sizeValue: "S" }),
    ).toBe("accepted");
    expect(
      await insertVariant(second.id, { sizeType: "LETTER", sizeValue: "S" }),
    ).toBe("accepted");
  });

  test("an archived variant keeps its size", async () => {
    const variant = await createVariant(db, {
      sizeType: "LETTER",
      sizeValue: "S",
    });
    await db.variant.update({
      where: { id: variant.id },
      data: { archivedAt: new Date() },
    });

    expect(
      await insertVariant(variant.articleModelId, {
        sizeType: "LETTER",
        sizeValue: "S",
      }),
    ).toBe(taken);
  });

  test("a rename cannot take a size already used", async () => {
    const first = await createVariant(db, {
      sizeType: "LETTER",
      sizeValue: "S",
    });
    const second = await createVariant(db, {
      articleModelId: first.articleModelId,
      sizeType: "LETTER",
      sizeValue: "M",
    });

    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "ArticleVariant" SET "sizeValue" = 'S' WHERE "id" = ${second.id}`,
      ),
    ).toBe(taken);
  });
});

describe("an article model's colours point at the Colour table", () => {
  const insertColour = (articleModelId: string, colourId: string) =>
    refusalOf(
      () => db.$executeRaw`
        INSERT INTO "ArticleModelColour" ("articleModelId", "colourId")
        VALUES (${articleModelId}, ${colourId})`,
    );

  test("an unknown colour is refused", async () => {
    const model = await createArticleModel(db);

    expect(await insertColour(model.id, randomUUID())).toBe(
      "23503 ArticleModelColour_colourId_fkey",
    );
  });

  test("a colour is stored once per model", async () => {
    const model = await createArticleModel(db);

    expect(await insertColour(model.id, startingColourIds.RED)).toBe(
      "accepted",
    );
    expect(await insertColour(model.id, startingColourIds.RED)).toBe(
      "23505 ArticleModelColour_pkey",
    );
  });

  test("the same colour belongs to several models", async () => {
    const first = await createArticleModel(db);
    const second = await createArticleModel(db);
    await insertColour(first.id, startingColourIds.RED);

    expect(await insertColour(second.id, startingColourIds.RED)).toBe(
      "accepted",
    );
  });

  test("a colour needs its model, and goes with it", async () => {
    expect(await insertColour(randomUUID(), startingColourIds.RED)).toBe(
      "23503 ArticleModelColour_articleModelId_fkey",
    );

    const model = await createArticleModel(db, {
      colours: ["RED", "BLUE"],
    });
    await db.articleModel.delete({ where: { id: model.id } });

    expect(await db.articleModelColour.count()).toBe(0);
  });

  test("a colour that an article model has cannot be deleted", async () => {
    const model = await createArticleModel(db, { colours: ["RED"] });

    expect(
      await refusalOf(() =>
        db.colour.delete({ where: { id: startingColourIds.RED } }),
      ),
    ).toBe("23001 ArticleModelColour_colourId_fkey");
    expect(
      await db.colour.count({ where: { id: startingColourIds.RED } }),
    ).toBe(1);
    expect(model.id).toBeTruthy();
  });
});

describe("one booking window, which closes after it opens", () => {
  const opensAt = new Date("2027-01-10T08:00:00.000Z");
  const later = (milliseconds: number) =>
    new Date(opensAt.getTime() + milliseconds);

  const insertWindow = (id: number, closesAt = later(1000)) =>
    refusalOf(
      () => db.$executeRaw`
        INSERT INTO "BookingWindow" ("id", "opensAt", "closesAt", "updatedAt")
        VALUES (${id}::int, ${opensAt}, ${closesAt}, now())`,
    );

  test.each([0, 2, -1])("a window numbered %i is refused", async (id) => {
    expect(await insertWindow(id)).toBe("23514 BookingWindow_single_row_check");
  });

  test("there is no second window", async () => {
    expect(await insertWindow(1)).toBe("accepted");
    expect(await insertWindow(1)).toBe("23505 BookingWindow_pkey");
    expect(await insertWindow(2)).toBe("23514 BookingWindow_single_row_check");
  });

  test("an insert without a number takes the only one", async () => {
    await insertWindow(1);

    expect(
      await refusalOf(
        () => db.$executeRaw`
          INSERT INTO "BookingWindow" ("opensAt", "closesAt", "updatedAt")
          VALUES (${opensAt}, ${later(1000)}, now())`,
      ),
    ).toBe("23505 BookingWindow_pkey");
  });

  test("the window cannot be renumbered", async () => {
    await insertWindow(1);

    expect(
      await refusalOf(
        () => db.$executeRaw`UPDATE "BookingWindow" SET "id" = 2`,
      ),
    ).toBe("23514 BookingWindow_single_row_check");
  });

  test.each([
    { offset: -1000, expected: "23514 BookingWindow_period_check" },
    { offset: 0, expected: "23514 BookingWindow_period_check" },
    { offset: 1, expected: "accepted" },
  ])(
    "closing $offset ms after opening: $expected",
    async ({ offset, expected }) => {
      expect(await insertWindow(1, later(offset))).toBe(expected);
    },
  );

  test("an update cannot close the window before it opens", async () => {
    await insertWindow(1);

    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "BookingWindow" SET "closesAt" = "opensAt"`,
      ),
    ).toBe("23514 BookingWindow_period_check");
  });
});

describe("one submission id per coach", () => {
  const submissionId = "0190a000-0000-7000-8000-0000000000bb";
  const taken = "23505 Reservation_coachId_submissionId_key";

  test("the same coach cannot use it twice, in any letter case", async () => {
    const coach = await createCoach(db);

    expect(await insertReservation(coach.id, { submissionId })).toBe(
      "accepted",
    );
    expect(await insertReservation(coach.id, { submissionId })).toBe(taken);
    expect(
      await insertReservation(coach.id, {
        submissionId: submissionId.toUpperCase(),
      }),
    ).toBe(taken);
  });

  test("another coach can use the same id", async () => {
    const first = await createCoach(db);
    const second = await createCoach(db);

    expect(await insertReservation(first.id, { submissionId })).toBe(
      "accepted",
    );
    expect(await insertReservation(second.id, { submissionId })).toBe(
      "accepted",
    );
  });

  test("an update cannot reuse it", async () => {
    const { coach, reservation } = await booking();
    await insertReservation(coach.id, { submissionId });

    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "Reservation" SET "submissionId" = ${submissionId}::uuid
          WHERE "id" = ${reservation.id}`,
      ),
    ).toBe(taken);
  });

  test("it must be a UUID", async () => {
    const coach = await createCoach(db);

    expect(
      await insertReservation(coach.id, { submissionId: "not-an-id" }),
    ).toBe("22P02");
  });
});

describe("the confirmation result is a JSON object", () => {
  test("it is always present", async () => {
    const coach = await createCoach(db);

    expect(
      await insertReservation(coach.id, { confirmationResult: null }),
    ).toBe("23502 confirmationResult");
  });

  test.each(["null", "[]", '"booked"', "1", "true"])(
    "%s is refused",
    async (confirmationResult) => {
      const { coach, reservation } = await booking();
      const refused = "23514 Reservation_confirmationResult_check";

      expect(await insertReservation(coach.id, { confirmationResult })).toBe(
        refused,
      );
      expect(
        await refusalOf(
          () => db.$executeRaw`
            UPDATE "Reservation"
            SET "confirmationResult" = ${confirmationResult}::jsonb
            WHERE "id" = ${reservation.id}`,
        ),
      ).toBe(refused);
    },
  );
});

describe("each status has its own dates and admins", () => {
  const statuses = ["RESERVED", "CHECKED_OUT", "RETURNED", "CANCELLED"];
  // In the order of the bits below.
  const columns = [
    "checkedOutAt",
    "checkedOutById",
    "returnedAt",
    "returnedById",
    "cancelledAt",
  ];

  test("of every combination, exactly one per status is accepted", async () => {
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: `Équipe test ${randomUUID()}`,
      coachIds: [coach.id],
    });
    const accepted: string[] = [];
    const refusals = new Set<string>();

    for (const status of statuses) {
      for (let bits = 0; bits < 2 ** columns.length; bits++) {
        const filled = columns.map((_, index) => Boolean(bits & (1 << index)));
        const [outAt, outBy, backAt, backBy, cancelledAt] = filled;
        const outcome = await refusalOf(
          () => db.$executeRaw`
            INSERT INTO "Reservation" ("id", "coachId", "teamId", "teamName",
              "submissionId", "confirmationResult", "updatedAt", "status",
              "checkedOutAt", "checkedOutById",
              "returnedAt", "returnedById", "cancelledAt")
            VALUES (${randomUUID()}, ${coach.id}, ${team.id}, 'Équipe',
              ${randomUUID()}::uuid, '{}', now(),
              ${status}::"ReservationStatus",
              CASE WHEN ${outAt}::boolean THEN now() END,
              CASE WHEN ${outBy}::boolean THEN ${coach.id} END,
              CASE WHEN ${backAt}::boolean THEN now() END,
              CASE WHEN ${backBy}::boolean THEN ${coach.id} END,
              CASE WHEN ${cancelledAt}::boolean THEN now() END)`,
        );
        if (outcome === "accepted") {
          const names = columns.filter((_, index) => filled[index]);
          accepted.push(`${status}: ${names.join(" ")}`);
        } else {
          refusals.add(outcome);
        }
      }
    }

    expect(accepted).toEqual([
      "RESERVED: ",
      "CHECKED_OUT: checkedOutAt checkedOutById",
      "RETURNED: checkedOutAt checkedOutById returnedAt returnedById",
      "CANCELLED: cancelledAt",
    ]);
    expect([...refusals]).toEqual(["23514 Reservation_status_dates_check"]);
  });

  test.each(["CHECKED_OUT", "RETURNED", "CANCELLED"])(
    "a status cannot become %s without its dates",
    async (status) => {
      const { reservation } = await booking();

      expect(
        await refusalOf(
          () => db.$executeRaw`
            UPDATE "Reservation" SET "status" = ${status}::"ReservationStatus"
            WHERE "id" = ${reservation.id}`,
        ),
      ).toBe("23514 Reservation_status_dates_check");
    },
  );

  test("there is no other status", async () => {
    const { reservation } = await booking();

    expect(
      await refusalOf(
        () => db.$executeRaw`
          UPDATE "Reservation" SET "status" = ${"LOST"}::"ReservationStatus"
          WHERE "id" = ${reservation.id}`,
      ),
    ).toBe("22P02");
  });
});

describe("reservation lines", () => {
  const badQuantity = "23514 ReservationLine_quantity_check";
  const badReturn = "23514 ReservationLine_returnedQty_check";
  const removedReturn = "23514 ReservationLine_removed_not_returned_check";

  const updateLine = (quantity: number, returnedQty: number | null) =>
    refusalOf(
      () => db.$executeRaw`
        UPDATE "ReservationLine"
        SET "quantity" = ${quantity}::int, "returnedQty" = ${returnedQty}::int`,
    );

  test.each([
    { quantity: -1, expected: badQuantity },
    { quantity: 0, expected: badQuantity },
    { quantity: 1, expected: "accepted" },
  ])("a quantity of $quantity: $expected", async ({ quantity, expected }) => {
    const { reservation, variant } = await booking();

    expect(await insertLine(reservation.id, variant.id, { quantity })).toBe(
      expected,
    );

    await db.reservationLine.deleteMany();
    await insertLine(reservation.id, variant.id);
    expect(await updateLine(quantity, null)).toBe(expected);
  });

  test.each([
    { returnedQty: null, expected: "accepted" },
    { returnedQty: -1, expected: badReturn },
    { returnedQty: 0, expected: "accepted" },
    { returnedQty: 2, expected: "accepted" },
    { returnedQty: 3, expected: badReturn },
  ])(
    "$returnedQty returned out of 2: $expected",
    async ({ returnedQty, expected }) => {
      const { reservation, variant } = await booking();

      expect(
        await insertLine(reservation.id, variant.id, { returnedQty }),
      ).toBe(expected);

      await db.reservationLine.deleteMany();
      await insertLine(reservation.id, variant.id);
      expect(await updateLine(2, returnedQty)).toBe(expected);
    },
  );

  test("the quantity cannot drop below what came back", async () => {
    const { reservation, variant } = await booking();
    await insertLine(reservation.id, variant.id, { returnedQty: 2 });

    expect(await updateLine(1, 2)).toBe(badReturn);
  });

  test("a removed line has nothing returned", async () => {
    const { reservation, variant } = await booking();

    expect(
      await insertLine(reservation.id, variant.id, {
        removed: true,
        returnedQty: 0,
      }),
    ).toBe(removedReturn);

    await insertLine(reservation.id, variant.id, { removed: true });
    expect(await updateLine(2, 1)).toBe(removedReturn);
  });

  test("a returned line cannot be removed", async () => {
    const { reservation, variant } = await booking();
    await insertLine(reservation.id, variant.id, { returnedQty: 2 });

    expect(
      await refusalOf(
        () => db.$executeRaw`UPDATE "ReservationLine" SET "removedAt" = now()`,
      ),
    ).toBe(removedReturn);
  });

  test("a variant has one line per reservation, even once removed", async () => {
    const { reservation, variant } = await booking();
    await insertLine(reservation.id, variant.id, { removed: true });

    expect(await insertLine(reservation.id, variant.id)).toBe(
      "23505 ReservationLine_reservationId_variantId_key",
    );
  });
});

describe("a record always points at one that exists", () => {
  const missing = "0190a000-0000-7000-8000-00000000dead";

  test("a variant needs its model", async () => {
    expect(await insertVariant(missing, {})).toBe(
      "23503 ArticleVariant_articleModelId_fkey",
    );
  });

  test("a reservation needs its coach", async () => {
    expect(await insertReservation(missing)).toBe(
      "23503 Reservation_coachId_fkey",
    );
  });

  test("a line needs its reservation and its variant", async () => {
    const { reservation, variant } = await booking();

    expect(await insertLine(missing, variant.id)).toBe(
      "23503 ReservationLine_reservationId_fkey",
    );
    expect(await insertLine(reservation.id, missing)).toBe(
      "23503 ReservationLine_variantId_fkey",
    );
  });

  test.each(["checkedOutById", "returnedById"])(
    "%s must be an account",
    async (column) => {
      const { coach, reservation } = await booking();
      const handedOut = column === "checkedOutById" ? missing : coach.id;
      const takenBack = column === "returnedById" ? missing : coach.id;

      expect(
        await refusalOf(
          () => db.$executeRaw`
            UPDATE "Reservation" SET "status" = 'RETURNED',
              "checkedOutAt" = now(), "checkedOutById" = ${handedOut},
              "returnedAt" = now(), "returnedById" = ${takenBack}
            WHERE "id" = ${reservation.id}`,
        ),
      ).toBe(`23503 Reservation_${column}_fkey`);
    },
  );
});

describe("deleting never removes history", () => {
  // PostgreSQL 18 reports a refused delete as 23001 (restrict_violation).
  const kept = (constraint: string) => `23001 ${constraint}`;

  const remove = (
    table: "ArticleModel" | "ArticleVariant" | "Reservation" | "User",
  ) => refusalOf(() => db.$executeRawUnsafe(`DELETE FROM "${table}"`));

  async function history() {
    const records = await booking();
    await insertLine(records.reservation.id, records.variant.id);
    return records;
  }

  const counts = async () => ({
    models: await db.articleModel.count(),
    variants: await db.variant.count(),
    reservations: await db.reservation.count(),
    lines: await db.reservationLine.count(),
    users: await db.user.count(),
  });

  test.each([
    ["ArticleModel", "ArticleVariant_articleModelId_fkey"],
    ["ArticleVariant", "ReservationLine_variantId_fkey"],
    ["Reservation", "ReservationLine_reservationId_fkey"],
    ["User", "Reservation_coachId_fkey"],
  ] as const)("a %s with history stays", async (table, constraint) => {
    await history();

    expect(await remove(table)).toBe(kept(constraint));
    expect(await counts()).toEqual({
      models: 1,
      variants: 1,
      reservations: 1,
      lines: 1,
      users: 1,
    });
  });

  test.each(["checkedOutById", "returnedById"])(
    "the admin in %s stays",
    async (column) => {
      const { coach, reservation } = await history();
      const admin = await createCoach(db);
      const handedOut = column === "checkedOutById" ? admin.id : coach.id;
      const takenBack = column === "returnedById" ? admin.id : coach.id;
      await db.reservation.update({
        where: { id: reservation.id },
        data: {
          status: "RETURNED",
          checkedOutAt: new Date(),
          checkedOutById: handedOut,
          returnedAt: new Date(),
          returnedById: takenBack,
        },
      });

      expect(
        await refusalOf(
          () => db.$executeRaw`DELETE FROM "User" WHERE "id" = ${admin.id}`,
        ),
      ).toBe(kept(`Reservation_${column}_fkey`));
      expect(
        await db.reservation.findUnique({ where: { id: reservation.id } }),
      ).toMatchObject({
        checkedOutById: handedOut,
        returnedById: takenBack,
      });
    },
  );

  test("a refused user deletion keeps their password and sessions", async () => {
    const { coach } = await history();
    await db.account.create({
      data: { userId: coach.id, providerId: "credential", accountId: coach.id },
    });
    await db.session.create({
      data: {
        userId: coach.id,
        token: randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    expect(await remove("User")).toBe(kept("Reservation_coachId_fkey"));
    expect(await db.account.count()).toBe(1);
    expect(await db.session.count()).toBe(1);
  });

  test("records without history can be deleted", async () => {
    await createVariant(db);

    expect(await remove("ArticleVariant")).toBe("accepted");
    expect(await remove("ArticleModel")).toBe("accepted");
  });
});

describe("what the database holds", () => {
  test("deletes follow only sign-in data and a model's colours", async () => {
    // Anything that deletes or blanks rows by itself: cascade, set null and
    // set default. A new one must be argued for here.
    const rows = await db.$queryRaw<{ name: string }[]>`
      SELECT conname::text AS name FROM pg_constraint
      WHERE contype = 'f' AND connamespace = current_schema()::regnamespace
        AND confdeltype IN ('c', 'n', 'd')
      ORDER BY 1`;

    expect(rows.map(({ name }) => name)).toEqual([
      "Account_userId_fkey",
      // A model's colours describe the model, not a record of the past: they
      // go with it instead of keeping it undeletable (decision 045). The colour
      // they point at restricts its deletion.
      "ArticleModelColour_articleModelId_fkey",
      "Session_userId_fkey",
      // A coach's teams describe the account, not a record of the past: the
      // links go with it, while reservations and the team itself stay
      // (decision 034). PostgreSQL sorts these identifiers after the others.
      "_CoachTeams_A_fkey",
      "_CoachTeams_B_fkey",
    ]);
  });

  test("every hand-written check is there", async () => {
    const rows = await db.$queryRaw<{ name: string }[]>`
      SELECT conname::text AS name FROM pg_constraint
      WHERE contype = 'c' AND connamespace = current_schema()::regnamespace
        AND convalidated
      ORDER BY conname COLLATE "C"`;

    expect(rows.map(({ name }) => name)).toEqual(
      [
        "BookingWindow_period_check",
        "BookingWindow_single_row_check",
        "Colour_hex_check",
        "Colour_name_check",
        "ArticleCategory_name_check",
        "ArticleCategory_symbol_check",
        "ArticleModel_name_check",
        "Reservation_confirmationResult_check",
        "Reservation_status_dates_check",
        "Reservation_teamName_check",
        "ReservationLine_quantity_check",
        "ReservationLine_removed_not_returned_check",
        "ReservationLine_returnedQty_check",
        "Team_name_check",
        "User_email_lowercase_check",
        "ArticleVariant_size_check",
        "ArticleVariant_stock_check",
      ].sort(),
    );
  });

  test("the article tables have exactly these indexes", async () => {
    const rows = await db.$queryRaw<{ index: string }[]>`
      SELECT regexp_replace(indexdef, '^CREATE (UNIQUE )?INDEX .* USING btree ',
          tablename || CASE WHEN indexdef LIKE 'CREATE UNIQUE%'
            THEN ' unique ' ELSE ' ' END) AS index
      FROM pg_indexes
      WHERE schemaname = current_schema() AND tablename IN ('ArticleModel',
        'ArticleVariant', 'ArticleModelColour', 'BookingWindow', 'Reservation',
        'ReservationLine')`;

    expect(rows.map(({ index }) => index).sort()).toEqual(
      [
        "BookingWindow unique (id)",
        // Written by hand in the pagination migration: the catalogue's order
        // and cursor, on the name without case or accents.
        'ArticleModel (catalogue_name_key(name), id) WHERE ("archivedAt" IS NULL)',
        // The admin catalogue's archived section (list pagination migration).
        'ArticleModel (catalogue_name_key(name), id) WHERE ("archivedAt" IS NOT NULL)',
        // The admin catalogue's « Tous » state, which has no predicate: the
        // partial indexes above cannot serve its order (050 migration).
        "ArticleModel (catalogue_name_key(name), id)",
        "ArticleModel unique (id)",
        // The category filter of the admin catalogue and of the coach
        // catalogue (categories migration).
        'ArticleModel ("categoryId")',
        'Reservation unique ("coachId", "submissionId")',
        "Reservation unique (id)",
        'Reservation (status, "createdAt")',
        'Reservation ("teamId")',
        // Written by hand in the list pagination migration: the admin and
        // coach reservation orders, and the losses order.
        'Reservation ("createdAt" DESC, id DESC)',
        'Reservation (status, "createdAt" DESC, id DESC)',
        'Reservation ("teamId", "createdAt" DESC, id DESC)',
        'Reservation ("coachId", "createdAt" DESC, id DESC)',
        // The coach's home screen: their reservations in progress, counted
        // and shown most recent first (home screen migration).
        'Reservation ("coachId", "createdAt" DESC, id DESC) WHERE (status = ANY (ARRAY[\'RESERVED\'::"ReservationStatus", \'CHECKED_OUT\'::"ReservationStatus"]))',
        'Reservation ("returnedAt" DESC) WHERE (status = \'RETURNED\'::"ReservationStatus")',
        // Written by hand in the Gestion hub migration: the hub's order for the
        // reservations that still need an action.
        `Reservation ("createdAt", id) WHERE (status = ANY (ARRAY['RESERVED'::"ReservationStatus", 'CHECKED_OUT'::"ReservationStatus"]))`,
        'ReservationLine unique ("reservationId", "variantId")',
        'ReservationLine ("variantId")',
        // Written by hand in the losses migration: only the lines that lost
        // something, the read of the losses list filters on.
        'ReservationLine ("reservationId") WHERE (("returnedQty" IS NOT NULL) AND ("returnedQty" < quantity))',
        "ReservationLine unique (id)",
        // The join from a model to its active variants, for the list and its
        // size options (pagination migration).
        'ArticleVariant ("articleModelId", "archivedAt")',
        // Written by hand in the catalogue available-variant migration: the
        // coach catalogue reads only active variants in stock, for the list,
        // its size filter and its size options (docs/DECISIONS.md, 069).
        'ArticleVariant ("articleModelId", "sizeValue") INCLUDE ("sizeType", "availableQty") WHERE (("archivedAt" IS NULL) AND ("availableQty" > 0))',
        // A size is unique per model and colour, colourless variants included:
        // written by hand with NULLS NOT DISTINCT (stock by colour migration).
        'ArticleVariant unique ("articleModelId", "sizeValue", "colourId") NULLS NOT DISTINCT',
        // The foreign key to the colour (stock by colour migration).
        'ArticleVariant ("colourId")',
        "ArticleVariant unique (id)",
        'ArticleModelColour ("colourId")',
        'ArticleModelColour unique ("articleModelId", "colourId")',
      ].sort(),
    );
  });
});
