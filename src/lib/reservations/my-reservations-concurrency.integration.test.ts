// The races the rules are for: a double cancel, two removals of one line, a
// removal against a checkout, and a rush of cancellations and removals. Stock
// is never restored twice, and what each variant holds always matches its
// open lines ("Stock rules" in docs/TECHNICAL_PLAN.md; docs/DECISIONS.md,
// 010 and 028). On a real PostgreSQL.
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import {
  cancelMyReservation,
  removeMyReservationLine,
} from "@/lib/reservations/my-reservations";
import {
  createCoach,
  createReservation,
  createVariant,
} from "../../../tests/support/costume-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

// What the Server Actions do: each operation is one transaction.
const cancel = (input: Parameters<typeof cancelMyReservation>[1]) =>
  db.$transaction((tx) => cancelMyReservation(tx, input));
const removeLine = (input: Parameters<typeof removeMyReservationLine>[1]) =>
  db.$transaction((tx) => removeMyReservationLine(tx, input));

const availableOf = async (id: string) =>
  (await db.variant.findUniqueOrThrow({ where: { id } })).availableQty;

const statusOf = async (id: string) =>
  (await db.reservation.findUniqueOrThrow({ where: { id } })).status;

const lineOf = async (reservationId: string, variantId: string) => {
  const line = await db.reservationLine.findFirstOrThrow({
    where: { reservationId, variantId },
  });
  return line;
};

// The checkout of T014, written here as it will be: the status change names
// the status it expects, which locks the reservation row before any stock
// moves (stock rule 6). A removal uses the same lock, so the two cannot both
// land.
const checkOut = (reservationId: string, adminId: string) =>
  db.$executeRaw`
    UPDATE "Reservation"
    SET "status" = 'CHECKED_OUT', "checkedOutAt" = now(),
        "checkedOutById" = ${adminId}, "updatedAt" = now()
    WHERE "id" = ${reservationId} AND "status" = 'RESERVED'`;

describe("two operations on the same reservation at the same moment", () => {
  test("a double cancel restores the stock once", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 3 }],
    });

    const results = await Promise.all([
      cancel({ coachId: coach.id, reservationId: reservation.id }),
      cancel({ coachId: coach.id, reservationId: reservation.id }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "cancelled",
      "not-reserved",
    ]);
    expect(await availableOf(variant.id)).toBe(5);
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
  });

  test("two removals of one line restore the stock once", async () => {
    const coach = await createCoach(db);
    const first = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "M", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [
        { variantId: first.id, quantity: 2 },
        { variantId: second.id, quantity: 1 },
      ],
    });
    const line = await lineOf(reservation.id, first.id);
    const input = {
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
    };

    const results = await Promise.all([removeLine(input), removeLine(input)]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "already-removed",
      "removed",
    ]);
    expect(await availableOf(first.id)).toBe(5);
    expect(await availableOf(second.id)).toBe(4);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("a cancel racing a removal restores every piece exactly once", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const line = await lineOf(reservation.id, variant.id);

    const results = await Promise.all([
      cancel({ coachId: coach.id, reservationId: reservation.id }),
      removeLine({
        coachId: coach.id,
        reservationId: reservation.id,
        lineId: line.id,
      }),
    ]);

    // Whichever landed first, the other matched no RESERVED row: the two
    // pieces came back once, and the reservation is cancelled. A removal that
    // lands first removes the only line, so it answers "removed" and cancels
    // the reservation itself (stock rule 7).
    const statuses = results.map(({ status }) => status).sort();
    expect([
      ["cancelled", "not-reserved"],
      ["not-reserved", "removed"],
    ]).toContainEqual(statuses);
    const removal = results[1];
    if (removal.status === "removed") {
      expect(removal.cancelled).toBe(true);
    } else {
      expect(removal).toEqual({ status: "not-reserved" });
    }
    expect(await availableOf(variant.id)).toBe(5);
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
  });
});

describe("a removal racing with a checkout", () => {
  test("the checkout lands first: the removal is refused and restores nothing", async () => {
    const coach = await createCoach(db);
    const admin = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const line = await lineOf(reservation.id, variant.id);

    expect(await checkOut(reservation.id, admin.id)).toBe(1);
    const result = await removeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
    });

    expect(result).toEqual({ status: "not-reserved" });
    expect(await statusOf(reservation.id)).toBe("CHECKED_OUT");
    // The line's stock is still held by the checked-out reservation.
    expect(await availableOf(variant.id)).toBe(3);
  });

  test("the removal lands first: the checkout matches no RESERVED row", async () => {
    const coach = await createCoach(db);
    const admin = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const line = await lineOf(reservation.id, variant.id);

    const result = await removeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
    });

    expect(result).toEqual({ status: "removed", cancelled: true });
    // Removing the last line cancelled the reservation: there is nothing
    // left to check out.
    expect(await checkOut(reservation.id, admin.id)).toBe(0);
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
    expect(await availableOf(variant.id)).toBe(5);
  });

  test("started at the same moment, only one of them lands", async () => {
    const admin = await createCoach(db);
    for (let round = 0; round < 8; round += 1) {
      const coach = await createCoach(db);
      const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
      const reservation = await createReservation(db, coach.id, {
        lines: [{ variantId: variant.id, quantity: 2 }],
      });
      const line = await lineOf(reservation.id, variant.id);

      const [removal, checkedOut] = await Promise.all([
        removeLine({
          coachId: coach.id,
          reservationId: reservation.id,
          lineId: line.id,
        }),
        checkOut(reservation.id, admin.id),
      ]);

      // Exactly one of the two landed. The removal restored the stock only
      // when the checkout did not, and the checkout kept it only when the
      // removal did not.
      if (removal.status === "removed") {
        expect(removal.cancelled).toBe(true);
        expect(checkedOut).toBe(0);
        expect(await statusOf(reservation.id)).toBe("CANCELLED");
        expect(await availableOf(variant.id)).toBe(5);
      } else {
        expect(removal).toEqual({ status: "not-reserved" });
        expect(checkedOut).toBe(1);
        expect(await statusOf(reservation.id)).toBe("CHECKED_OUT");
        expect(await availableOf(variant.id)).toBe(3);
      }
    }
  });
});

describe("a rush of cancellations and removals", () => {
  test("each variant holds exactly the quantity of its open lines", async () => {
    const coaches = [];
    for (let index = 0; index < 8; index += 1) {
      coaches.push(await createCoach(db));
    }
    // Four variants every reservation reaches, so concurrent stock changes
    // meet on the same rows. Stock rule 4 keeps them ordered by variant id.
    const variants = [];
    for (let index = 0; index < 4; index += 1) {
      variants.push(
        await createVariant(db, {
          sizeValue: String(index + 2),
          totalQty: 20,
        }),
      );
    }
    // Every coach books two lines; the pairs differ so the rush mixes the
    // variants.
    const booked = [];
    for (const [index, coach] of coaches.entries()) {
      const first = variants[index % variants.length];
      const second = variants[(index + 2) % variants.length];
      const reservation = await createReservation(db, coach.id, {
        teamName: `Équipe ${index}`,
        lines: [
          { variantId: first.id, quantity: 1 },
          { variantId: second.id, quantity: 2 },
        ],
      });
      const firstLine = await lineOf(reservation.id, first.id);
      booked.push({ coach, reservation, firstLine });
    }

    // Half the coaches cancel their whole reservation; the others remove
    // their first line, all at the same moment.
    const answers = await Promise.all([
      ...booked
        .slice(0, 4)
        .map(({ coach, reservation }) =>
          cancel({ coachId: coach.id, reservationId: reservation.id }),
        ),
      ...booked.slice(4).map(({ coach, reservation, firstLine }) =>
        removeLine({
          coachId: coach.id,
          reservationId: reservation.id,
          lineId: firstLine.id,
        }),
      ),
    ]);

    // Every answer is one the screens can show: none failed, none was told
    // the reservation had vanished while it was the coach's own.
    for (const answer of answers) {
      expect(["cancelled", "removed"]).toContain(answer.status);
    }

    // What every variant holds is what its open lines say, whatever the
    // races answered (acceptance criterion: total minus available equals the
    // quantity on the open lines).
    const held = await db.reservationLine.groupBy({
      by: ["variantId"],
      where: { removedAt: null, reservation: { status: "RESERVED" } },
      _sum: { quantity: true },
    });
    const heldByVariant = new Map(
      held.map(({ variantId, _sum }) => [variantId, _sum.quantity ?? 0]),
    );
    for (const variant of variants) {
      expect(await availableOf(variant.id)).toBe(
        variant.totalQty - (heldByVariant.get(variant.id) ?? 0),
      );
    }
  }, 60_000);
});
