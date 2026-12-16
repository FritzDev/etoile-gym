// The races the rules are for: a double cancel, two removals of one line, a
// removal against a checkout, and a rush of cancellations and removals. Stock
// is never restored twice, and what each variant holds always matches its
// open lines ("Stock rules" in docs/TECHNICAL_PLAN.md; docs/DECISIONS.md,
// 010 and 028). On a real PostgreSQL.
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import {
  cancelMyReservation,
  changeMyReservationLine,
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
const changeLine = (input: Parameters<typeof changeMyReservationLine>[1]) =>
  db.$transaction((tx) => changeMyReservationLine(tx, input));

// A raise re-books, so the rush needs an open booking window.
const openBooking = () =>
  db.bookingWindow.create({
    data: {
      opensAt: new Date(Date.now() - 60_000),
      closesAt: new Date(Date.now() + 3_600_000),
    },
  });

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

describe("two changes of one line at the same moment", () => {
  test("the same target quantity lands once; the other change does nothing", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const line = await lineOf(reservation.id, variant.id);
    await openBooking();
    const input = {
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 3,
    };

    const results = await Promise.all([changeLine(input), changeLine(input)]);

    // The reservation row serializes the two: the second saw the first's
    // quantity and answered that the line already holds it.
    expect(results.map(({ status }) => status).sort()).toEqual([
      "changed",
      "unchanged",
    ]);
    expect(await availableOf(variant.id)).toBe(2);
    expect((await lineOf(reservation.id, variant.id)).quantity).toBe(3);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("two different targets both land; the stock matches the last one", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "M", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const line = await lineOf(reservation.id, variant.id);
    await openBooking();
    const input = {
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
    };

    const results = await Promise.all([
      changeLine({ ...input, quantity: 3 }),
      changeLine({ ...input, quantity: 4 }),
    ]);

    // Each transaction read the line under the reservation's lock: the two
    // raises applied their own difference to whatever the other left.
    expect(results.map(({ status }) => status).sort()).toEqual([
      "changed",
      "changed",
    ]);
    const quantity = (await lineOf(reservation.id, variant.id)).quantity;
    expect([3, 4]).toContain(quantity);
    expect(await availableOf(variant.id)).toBe(5 - quantity);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });
});

describe("a change racing with a removal of the same line", () => {
  test("the removal always lands; the change only when it held the row first", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const line = await lineOf(reservation.id, variant.id);
    await openBooking();
    const input = {
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
    };

    const [change, removal] = await Promise.all([
      changeLine({ ...input, quantity: 3 }),
      removeLine(input),
    ]);

    // The removal always lands, whatever the change did: if the change went
    // first, the raised quantity was still an open line the removal then
    // took out whole; if the removal went first, taking out the last line
    // cancelled the reservation, and the change's SELECT then matched no
    // RESERVED row. There is no already-removed here: no committed state
    // ever holds the line removed while the reservation is still RESERVED.
    expect(removal.status).toBe("removed");
    expect(["changed", "not-reserved"]).toContain(change.status);
    expect(await availableOf(variant.id)).toBe(5);
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
  });
});

describe("a change racing with a checkout", () => {
  test("started at the same moment, the checkout lands either way; the change only when it held the row first", async () => {
    const admin = await createCoach(db);
    await openBooking();
    for (let round = 0; round < 8; round += 1) {
      const coach = await createCoach(db);
      const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
      // One team per round: the helper reuses a team by name, and a coach
      // raises only for a team that is still their own (L58).
      const reservation = await createReservation(db, coach.id, {
        teamName: `Équipe manche ${round}`,
        lines: [{ variantId: variant.id, quantity: 2 }],
      });
      const line = await lineOf(reservation.id, variant.id);

      const [change, checkedOut] = await Promise.all([
        changeLine({
          coachId: coach.id,
          reservationId: reservation.id,
          lineId: line.id,
          quantity: 3,
        }),
        checkOut(reservation.id, admin.id),
      ]);

      // The checkout lands either way: a quantity change keeps the
      // reservation RESERVED, so the checkout's conditional update matches
      // the row even when it waited for the change's lock (stock rule 6
      // names the status it expects, and a change does not change it).
      // What the race decides is the change: it booked the extra piece only
      // when its own SELECT held the row before the checkout took it.
      expect(checkedOut).toBe(1);
      expect(await statusOf(reservation.id)).toBe("CHECKED_OUT");
      if (change.status === "changed") {
        expect((await lineOf(reservation.id, variant.id)).quantity).toBe(3);
        expect(await availableOf(variant.id)).toBe(2);
      } else {
        expect(change).toEqual({ status: "not-reserved" });
        expect((await lineOf(reservation.id, variant.id)).quantity).toBe(2);
        expect(await availableOf(variant.id)).toBe(3);
      }
    }
  });
});

describe("two coaches raising for the same pieces", () => {
  test("one gets them; the other is told the stock is short", async () => {
    const first = await createCoach(db);
    const second = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    // One team per coach: the helper reuses a team by name, and a coach
    // raises only for a team that is still their own.
    const firstReservation = await createReservation(db, first.id, {
      teamName: "Équipe une",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const secondReservation = await createReservation(db, second.id, {
      teamName: "Équipe deux",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const firstLine = await lineOf(firstReservation.id, variant.id);
    const secondLine = await lineOf(secondReservation.id, variant.id);
    await openBooking();

    // One piece is left, and both coaches ask for it at the same moment.
    const results = await Promise.all([
      changeLine({
        coachId: first.id,
        reservationId: firstReservation.id,
        lineId: firstLine.id,
        quantity: 3,
      }),
      changeLine({
        coachId: second.id,
        reservationId: secondReservation.id,
        lineId: secondLine.id,
        quantity: 3,
      }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "changed",
      "short",
    ]);
    expect(await availableOf(variant.id)).toBe(0);
    const quantities = (
      await db.reservationLine.findMany({
        where: { variantId: variant.id, removedAt: null },
        select: { quantity: true },
      })
    ).map(({ quantity }) => quantity);
    expect(quantities.sort()).toEqual([2, 3]);
  });
});

describe("a rush of changes and cancellations", () => {
  test("each variant holds exactly the quantity of its open lines", async () => {
    await openBooking();
    const coaches = [];
    for (let index = 0; index < 8; index += 1) {
      coaches.push(await createCoach(db));
    }
    // Four variants every change reaches, so concurrent stock changes meet
    // on the same rows. Stock rule 4 keeps them ordered by variant id.
    const variants = [];
    for (let index = 0; index < 4; index += 1) {
      variants.push(
        await createVariant(db, {
          sizeValue: String(index + 2),
          totalQty: 40,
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
          { variantId: first.id, quantity: 2 },
          { variantId: second.id, quantity: 3 },
        ],
      });
      const firstLine = await lineOf(reservation.id, first.id);
      booked.push({ coach, reservation, firstLine });
    }

    // Half the coaches raise their first line; two lower it; the rest
    // cancel their whole reservation, all at the same moment.
    const answers = await Promise.all([
      ...booked.slice(0, 3).map(({ coach, reservation, firstLine }) =>
        changeLine({
          coachId: coach.id,
          reservationId: reservation.id,
          lineId: firstLine.id,
          quantity: 4,
        }),
      ),
      ...booked.slice(3, 5).map(({ coach, reservation, firstLine }) =>
        changeLine({
          coachId: coach.id,
          reservationId: reservation.id,
          lineId: firstLine.id,
          quantity: 1,
        }),
      ),
      ...booked
        .slice(5)
        .map(({ coach, reservation }) =>
          cancel({ coachId: coach.id, reservationId: reservation.id }),
        ),
    ]);

    // Every answer is one the screens can show: none failed, none was told
    // the reservation had vanished while it was the coach's own.
    for (const answer of answers) {
      expect(["changed", "cancelled"]).toContain(answer.status);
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
