// The rules that matter when two phones act at the same moment: stock, the
// submission id, the booking window and the variant size. Each is tried with
// many requests at once, and with one request that PostgreSQL shows waiting
// for another that has not committed yet.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { addVariant } from "@/lib/catalogue/catalogue";
import { startingColourIds } from "@/lib/catalogue/colors";
import { setColourDeactivated } from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import {
  createCoach,
  createCostumeModel,
  createTeam,
  createVariant,
} from "../../../tests/support/costume-records";
import { refusalOf } from "../../../tests/support/database-refusal";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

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

// Runs `second` while `first` has written and not committed. `first` ends only
// once PostgreSQL shows `second` waiting for it, so the two really overlap.
async function overlapping<T>(
  first: (transaction: Prisma.TransactionClient) => Promise<unknown>,
  second: () => Promise<T>,
  end: "commit" | "rollback" = "commit",
) {
  const rollback = new Error("rollback");
  let waiting: Promise<T> | undefined;
  await db
    .$transaction(
      async (transaction) => {
        await first(transaction);
        waiting = second();
        await untilOneRequestWaits();
        if (end === "rollback") {
          throw rollback;
        }
      },
      { timeout: 15_000 },
    )
    .catch((error) => {
      if (error !== rollback) {
        throw error;
      }
    });
  return await (waiting as Promise<T>);
}

const atOnce = <T>(count: number, request: (index: number) => Promise<T>) =>
  Promise.all(Array.from({ length: count }, (_, index) => request(index)));

const tally = (outcomes: string[]) => {
  const totals: Record<string, number> = {};
  for (const outcome of outcomes) {
    totals[outcome] = (totals[outcome] ?? 0) + 1;
  }
  return totals;
};

const availableOf = async (id: string) =>
  (await db.variant.findUniqueOrThrow({ where: { id } })).availableQty;

// The conditional, relative update of stock rules 2 and 3: one statement.
const book = (
  client: Prisma.TransactionClient,
  variantId: string,
  quantity: number,
) =>
  client.variant.updateMany({
    where: {
      id: variantId,
      availableQty: { gte: quantity },
      archivedAt: null,
      costumeModel: { archivedAt: null },
    },
    data: { availableQty: { decrement: quantity } },
  });

// The same decrement without its condition: only the check is left.
const takeBlindly = (
  client: Prisma.TransactionClient,
  variantId: string,
  quantity: number,
) =>
  client.$executeRaw`
    UPDATE "Variant" SET "availableQty" = "availableQty" - ${quantity}
    WHERE "id" = ${variantId}`;

describe("stock never goes below zero", () => {
  test("conditional updates book exactly what there is", async () => {
    const { id } = await createVariant(db, { totalQty: 5 });

    const results = await atOnce(20, () => book(db, id, 1));

    expect(results.filter(({ count }) => count === 1)).toHaveLength(5);
    expect(await availableOf(id)).toBe(0);
  });

  test("a quantity that no longer fits is not partly booked", async () => {
    const { id } = await createVariant(db, { totalQty: 5 });

    const results = await atOnce(8, () => book(db, id, 2));

    expect(results.filter(({ count }) => count === 1)).toHaveLength(2);
    expect(await availableOf(id)).toBe(1);
  });

  test("without the condition, the check stops the rest", async () => {
    const { id } = await createVariant(db, { totalQty: 5 });

    const outcomes = await atOnce(20, () =>
      refusalOf(() => takeBlindly(db, id, 1)),
    );

    expect(tally(outcomes)).toEqual({
      accepted: 5,
      "23514 Variant_stock_check": 15,
    });
    expect(await availableOf(id)).toBe(0);
  });

  test("a waiting booking sees what the first one took", async () => {
    const { id } = await createVariant(db, { totalQty: 3 });

    const second = await overlapping(
      (transaction) => book(transaction, id, 3),
      async () => await book(db, id, 1),
    );

    expect(second.count).toBe(0);
    expect(await availableOf(id)).toBe(0);
  });

  test("a waiting booking gets the stock the first one gave up", async () => {
    const { id } = await createVariant(db, { totalQty: 3 });

    const second = await overlapping(
      (transaction) => book(transaction, id, 3),
      async () => await book(db, id, 1),
      "rollback",
    );

    expect(second.count).toBe(1);
    expect(await availableOf(id)).toBe(2);
  });

  test("a waiting blind decrement hits the check", async () => {
    const { id } = await createVariant(db, { totalQty: 3 });

    const second = await overlapping(
      (transaction) => takeBlindly(transaction, id, 3),
      () => refusalOf(() => takeBlindly(db, id, 1)),
    );

    expect(second).toBe("23514 Variant_stock_check");
    expect(await availableOf(id)).toBe(0);
  });
});

describe("one reservation per submission id", () => {
  const taken = "23505 Reservation_coachId_submissionId_key";

  const submit = (
    client: Prisma.TransactionClient,
    coachId: string,
    teamId: string,
    submissionId: string,
  ) =>
    client.reservation.create({
      data: {
        coachId,
        teamId,
        teamName: "Équipe d'exemple",
        submissionId,
        confirmationResult: {},
      },
    });

  test("many identical submissions make one", async () => {
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: `Équipe ${randomUUID()}`,
      coachIds: [coach.id],
    });
    const submissionId = randomUUID();

    const outcomes = await atOnce(10, () =>
      refusalOf(() => submit(db, coach.id, team.id, submissionId)),
    );

    expect(tally(outcomes)).toEqual({ accepted: 1, [taken]: 9 });
    expect(await db.reservation.count()).toBe(1);
  });

  test("a waiting twin is refused once the first commits", async () => {
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: `Équipe ${randomUUID()}`,
      coachIds: [coach.id],
    });
    const submissionId = randomUUID();

    const second = await overlapping(
      (transaction) => submit(transaction, coach.id, team.id, submissionId),
      () => refusalOf(() => submit(db, coach.id, team.id, submissionId)),
    );

    expect(second).toBe(taken);
    expect(await db.reservation.count()).toBe(1);
  });
});

describe("one booking window", () => {
  const taken = "23505 BookingWindow_pkey";

  const open = (client: Prisma.TransactionClient) =>
    client.bookingWindow.create({
      data: {
        opensAt: new Date("2027-01-10T08:00:00.000Z"),
        closesAt: new Date("2027-01-20T18:00:00.000Z"),
      },
    });

  test("many first openings make one row", async () => {
    const outcomes = await atOnce(10, () => refusalOf(() => open(db)));

    expect(tally(outcomes)).toEqual({ accepted: 1, [taken]: 9 });
    expect(await db.bookingWindow.count()).toBe(1);
  });

  test("a waiting second row is refused once the first commits", async () => {
    const second = await overlapping(open, () => refusalOf(() => open(db)));

    expect(second).toBe(taken);
    expect(await db.bookingWindow.count()).toBe(1);
  });
});

describe("one variant size per model", () => {
  test("the same stored value makes one variant", async () => {
    const model = await createCostumeModel(db);

    const outcomes = await atOnce(4, () =>
      refusalOf(() =>
        createVariant(db, {
          costumeModelId: model.id,
          sizeType: "LETTER",
          sizeValue: "XS",
        }),
      ),
    );

    expect(tally(outcomes)).toEqual({
      accepted: 1,
      "23505 Variant_costumeModelId_sizeValue_key": 3,
    });
    expect(await db.variant.count()).toBe(1);
  });

  test("two colour variants may coexist, since they have no size value", async () => {
    const model = await createCostumeModel(db);

    const outcomes = await atOnce(2, (index) =>
      refusalOf(() =>
        createVariant(db, {
          costumeModelId: model.id,
          sizeType: "COLOR",
          colors: [index === 0 ? "RED" : "BLUE"],
        }),
      ),
    );

    expect(tally(outcomes)).toEqual({ accepted: 2 });
  });
});

describe("a deactivated colour is never newly added", () => {
  test("a variant write waits for a deactivation in flight, then refuses the colour", async () => {
    const model = await createCostumeModel(db);

    const second = await overlapping(
      (transaction) =>
        setColourDeactivated(transaction, {
          colourId: startingColourIds.RED,
          deactivated: true,
        }),
      () =>
        addVariant(db, {
          costumeModelId: model.id,
          sizeValue: "M",
          sizeType: "LETTER",
          sortOrder: 0,
          totalQty: 1,
          colors: [startingColourIds.RED],
        }),
    );

    expect(second).toEqual({ status: "color-unavailable" });
    expect(
      await db.variant.count({ where: { costumeModelId: model.id } }),
    ).toBe(0);
  });
});
