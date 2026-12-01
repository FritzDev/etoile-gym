// The my-reservations engine on a real PostgreSQL: the list of one's own
// reservations, and the two ways a coach frees stock again before checkout
// ("Stock rules" in docs/TECHNICAL_PLAN.md; docs/DECISIONS.md, 010 and 028).
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import {
  type CancelMyReservationResult,
  cancelMyReservation,
  listMyReservations,
  type RemoveMyLineResult,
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

const linesOf = async (id: string) =>
  db.reservationLine.findMany({ where: { reservationId: id } });

describe("the list of one's own reservations", () => {
  test("shows the coach's reservations only, with status, team, date and every line", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const variant = await createVariant(db, { label: "7 ans", totalQty: 8 });
    const own = await createReservation(db, coach.id, {
      teamName: "Poussines — pirates",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    await createReservation(db, other.id, {
      teamName: "Benjamins — acros",
      lines: [{ variantId: variant.id, quantity: 3 }],
    });

    const listed = await listMyReservations(db, { coachId: coach.id });

    expect(listed).toHaveLength(1);
    const [reservation] = listed;
    if (!reservation) {
      throw new Error("the coach's reservation is missing");
    }
    expect(reservation).toMatchObject({
      id: own.id,
      status: "RESERVED",
      teamName: "Poussines — pirates",
      createdAt: expect.any(Date),
      cancelledAt: null,
    });
    expect(reservation.lines).toEqual([
      {
        id: expect.any(String),
        variantId: variant.id,
        quantity: 2,
        removedAt: null,
        costumeModelName: "Short d'exemple",
        label: "7 ans",
      },
    ]);
    // The other coach's reservation is not here, not even its team.
    expect(listed.map(({ teamName }) => teamName)).not.toContain(
      "Benjamins — acros",
    );
  });

  test("newest first, and a removed line stays in the history", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { label: "S", totalQty: 8 });
    const older = await createReservation(db, coach.id, {
      teamName: "Plus ancienne",
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const newer = await createReservation(db, coach.id, {
      teamName: "Plus récente",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [line] = await linesOf(older.id);
    if (!line) {
      throw new Error("the older reservation needs a line");
    }
    await db.reservationLine.update({
      where: { id: line.id },
      data: { removedAt: new Date() },
    });

    const listed = await listMyReservations(db, { coachId: coach.id });

    expect(listed.map(({ id }) => id)).toEqual([newer.id, older.id]);
    expect(listed[1]?.lines).toEqual([
      expect.objectContaining({ id: line.id, removedAt: expect.any(Date) }),
    ]);
  });
});

describe("cancelling a reservation", () => {
  test("puts the open lines' stock back, and cancels even when booking is closed", async () => {
    const coach = await createCoach(db);
    const first = await createVariant(db, { label: "7 ans", totalQty: 5 });
    const second = await createVariant(db, { label: "XS", totalQty: 3 });
    // No booking window at all, and one closed by hand: cancelling is
    // allowed whatever the window says (docs/DECISIONS.md, 010).
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 60_000),
        closesAt: new Date(Date.now() - 30_000),
      },
    });
    const reservation = await createReservation(db, coach.id, {
      lines: [
        { variantId: first.id, quantity: 2 },
        { variantId: second.id, quantity: 1 },
      ],
    });

    const result = await cancel({
      coachId: coach.id,
      reservationId: reservation.id,
    });

    expect(result).toEqual({ status: "cancelled" });
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
    expect(await availableOf(first.id)).toBe(5);
    expect(await availableOf(second.id)).toBe(3);
    // The lines stay as they were: the history keeps what was cancelled
    // (docs/DECISIONS.md, 010).
    const lines = await linesOf(reservation.id);
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line.removedAt).toBeNull();
    }
    const cancelled = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(cancelled.cancelledAt).not.toBeNull();
  });

  test("does not put back the stock of an already removed line", async () => {
    const coach = await createCoach(db);
    const first = await createVariant(db, { label: "M", totalQty: 4 });
    const second = await createVariant(db, { label: "L", totalQty: 4 });
    const reservation = await createReservation(db, coach.id, {
      lines: [
        { variantId: first.id, quantity: 1 },
        { variantId: second.id, quantity: 2 },
      ],
    });
    // The coach removed the first line before cancelling.
    const lines = await linesOf(reservation.id);
    const removedLine = lines.find(({ variantId }) => variantId === first.id);
    if (!removedLine) {
      throw new Error("the reservation needs its first line");
    }
    await db.reservationLine.update({
      where: { id: removedLine.id },
      data: { removedAt: new Date() },
    });
    await db.variant.update({
      where: { id: first.id },
      data: { availableQty: { increment: removedLine.quantity } },
    });

    await cancel({ coachId: coach.id, reservationId: reservation.id });

    // The removed line's stock came back at its removal, not again now.
    expect(await availableOf(first.id)).toBe(4);
    expect(await availableOf(second.id)).toBe(4);
  });

  test("a second cancel changes nothing", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { label: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 3 }],
    });

    const first = await cancel({
      coachId: coach.id,
      reservationId: reservation.id,
    });
    const second = await cancel({
      coachId: coach.id,
      reservationId: reservation.id,
    });

    expect(first).toEqual({ status: "cancelled" });
    expect(second).toEqual({ status: "not-reserved" });
    expect(await availableOf(variant.id)).toBe(5);
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
  });

  test("another coach's reservation, or none, says not found", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const variant = await createVariant(db, { label: "S", totalQty: 5 });
    const reservation = await createReservation(db, other.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });

    const asOther = await cancel({
      coachId: coach.id,
      reservationId: reservation.id,
    });
    const asNothing = await cancel({
      coachId: coach.id,
      reservationId: randomUUID(),
    });

    expect(asOther).toEqual({ status: "not-found" });
    expect(asNothing).toEqual({ status: "not-found" });
    expect(await statusOf(reservation.id)).toBe("RESERVED");
    expect(await availableOf(variant.id)).toBe(3);
  });

  test("a reservation that is no longer RESERVED is refused", async () => {
    const coach = await createCoach(db);
    const admin = await createCoach(db);
    const variant = await createVariant(db, { label: "S", totalQty: 5 });
    const checkedOut = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    // What the checkout of T014 does: the status change names the status it
    // expects (stock rule 6).
    await db.$executeRaw`
      UPDATE "Reservation"
      SET "status" = 'CHECKED_OUT', "checkedOutAt" = now(),
          "checkedOutById" = ${admin.id}, "updatedAt" = now()
      WHERE "id" = ${checkedOut.id} AND "status" = 'RESERVED'`;

    const results: CancelMyReservationResult[] = [
      await cancel({ coachId: coach.id, reservationId: checkedOut.id }),
    ];
    const cancelled = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    await cancel({ coachId: coach.id, reservationId: cancelled.id });
    results.push(
      await cancel({ coachId: coach.id, reservationId: cancelled.id }),
    );

    expect(results).toEqual([
      { status: "not-reserved" },
      { status: "not-reserved" },
    ]);
    // The checked-out reservation still holds its stock: 5 - 2 booked, the
    // cancelled one gave its 1 back.
    expect(await statusOf(checkedOut.id)).toBe("CHECKED_OUT");
    expect(await availableOf(variant.id)).toBe(3);
  });
});

describe("removing a line", () => {
  test("puts the line's stock back and keeps it in the history", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { label: "7 ans", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      teamName: "Poussines — pirates",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }

    const result = await removeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
    });

    expect(result).toEqual({ status: "removed", cancelled: true });
    expect(await availableOf(variant.id)).toBe(5);
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
    // The removed line stays, with its removal date (docs/DECISIONS.md, 010).
    const [kept] = await linesOf(reservation.id);
    expect(kept?.removedAt).toEqual(expect.any(Date));
    const listed = await listMyReservations(db, { coachId: coach.id });
    expect(listed[0]?.status).toBe("CANCELLED");
  });

  test("the reservation stays RESERVED while another line is open", async () => {
    const coach = await createCoach(db);
    const first = await createVariant(db, { label: "7 ans", totalQty: 5 });
    const second = await createVariant(db, { label: "XS", totalQty: 3 });
    const reservation = await createReservation(db, coach.id, {
      lines: [
        { variantId: first.id, quantity: 2 },
        { variantId: second.id, quantity: 1 },
      ],
    });
    const lines = await linesOf(reservation.id);
    const removedLine = lines.find(({ variantId }) => variantId === first.id);
    if (!removedLine) {
      throw new Error("the reservation needs its first line");
    }

    const result = await removeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: removedLine.id,
    });

    expect(result).toEqual({ status: "removed", cancelled: false });
    expect(await availableOf(first.id)).toBe(5);
    expect(await availableOf(second.id)).toBe(2);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("a second removal of the same line restores the stock once", async () => {
    const coach = await createCoach(db);
    const first = await createVariant(db, { label: "7 ans", totalQty: 5 });
    const second = await createVariant(db, { label: "XS", totalQty: 3 });
    const reservation = await createReservation(db, coach.id, {
      lines: [
        { variantId: first.id, quantity: 2 },
        { variantId: second.id, quantity: 1 },
      ],
    });
    const lines = await linesOf(reservation.id);
    const removedLine = lines.find(({ variantId }) => variantId === first.id);
    if (!removedLine) {
      throw new Error("the reservation needs its first line");
    }
    const input = {
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: removedLine.id,
    };

    const [firstTry, secondTry] = [
      await removeLine(input),
      await removeLine(input),
    ];

    expect(firstTry).toEqual({ status: "removed", cancelled: false });
    expect(secondTry).toEqual({ status: "already-removed" });
    expect(await availableOf(first.id)).toBe(5);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("another coach's reservation, another reservation's line, or none: not found", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const variant = await createVariant(db, { label: "S", totalQty: 9 });
    const own = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const someoneElses = await createReservation(db, other.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [ownLine] = await linesOf(own.id);
    const [otherLine] = await linesOf(someoneElses.id);
    if (!ownLine || !otherLine) {
      throw new Error("both reservations need a line");
    }

    const results: RemoveMyLineResult[] = [
      // The line exists, but not on this coach's reservation.
      await removeLine({
        coachId: coach.id,
        reservationId: own.id,
        lineId: otherLine.id,
      }),
      // The reservation exists, but it is not this coach's.
      await removeLine({
        coachId: coach.id,
        reservationId: someoneElses.id,
        lineId: otherLine.id,
      }),
      await removeLine({
        coachId: coach.id,
        reservationId: randomUUID(),
        lineId: randomUUID(),
      }),
    ];

    expect(results).toEqual([
      { status: "not-found" },
      { status: "not-found" },
      { status: "not-found" },
    ]);
    expect(await availableOf(variant.id)).toBe(6);
    expect(await statusOf(own.id)).toBe("RESERVED");
    expect(await statusOf(someoneElses.id)).toBe("RESERVED");
    const line = await db.reservationLine.findUniqueOrThrow({
      where: { id: otherLine.id },
    });
    expect(line.removedAt).toBeNull();
  });

  test("is refused once the reservation is no longer RESERVED", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { label: "S", totalQty: 5 });
    const cancelled = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    await cancel({ coachId: coach.id, reservationId: cancelled.id });
    const [line] = await linesOf(cancelled.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }

    const result = await removeLine({
      coachId: coach.id,
      reservationId: cancelled.id,
      lineId: line.id,
    });

    expect(result).toEqual({ status: "not-reserved" });
    // The cancel already put the stock back; the removal adds nothing.
    expect(await availableOf(variant.id)).toBe(5);
  });
});
