// The my-reservations engine on a real PostgreSQL: the list of one's own
// reservations, and the two ways a coach frees stock again before checkout
// ("Stock rules" in docs/TECHNICAL_PLAN.md; docs/DECISIONS.md, 010 and 028).
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { db } from "@/lib/core/db";
import { decodePageCursor, type PageCursor } from "@/lib/core/pagination";
import {
  type CancelMyReservationResult,
  type ChangeMyLineResult,
  cancelMyReservation,
  changeMyReservationLine,
  countMyReservations,
  listMyReservations,
  parseMyReservationFilters,
  type RemoveMyLineResult,
  readMyReservationsHome,
  readMyReservationsPages,
  removeMyReservationLine,
} from "@/lib/reservations/my-reservations";
import {
  createArticleModel,
  createCoach,
  createReservation,
  createVariant,
} from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

// What the Server Actions do: each operation is one transaction.
const cancel = (input: Parameters<typeof cancelMyReservation>[1]) =>
  db.$transaction((tx) => cancelMyReservation(tx, input));
const removeLine = (input: Parameters<typeof removeMyReservationLine>[1]) =>
  db.$transaction((tx) => removeMyReservationLine(tx, input));
const changeLine = (input: Parameters<typeof changeMyReservationLine>[1]) =>
  db.$transaction((tx) => changeMyReservationLine(tx, input));

// The booking window the raise reads, with the database's clock.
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

const linesOf = async (id: string) =>
  db.reservationLine.findMany({ where: { reservationId: id } });

describe("the list of one's own reservations", () => {
  test("shows the coach's reservations only, with status, team, date and every line", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 8 });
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
        returnedQty: null,
        removedAt: null,
        articleModelName: "Short d'exemple",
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
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 8 });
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

  test("orders the lines as the catalogue does: by model, then the size's sort order", async () => {
    const coach = await createCoach(db);
    // Two models whose names sort the other way than the booking order,
    // with labels whose text order would put « 10 ans » before « 8 ans »
    // and interleave the models.
    const zorro = await db.articleModel.create({
      data: { name: "Zorro d'exemple", categoryId: startingCategoryIds.BOTTOM },
    });
    const abracadabra = await db.articleModel.create({
      data: {
        name: "Abracadabra d'exemple",
        categoryId: startingCategoryIds.TOP,
      },
    });
    const ten = await createVariant(db, {
      articleModelId: zorro.id,
      sizeValue: "10",
      sortOrder: 20,
      totalQty: 5,
    });
    const eight = await createVariant(db, {
      articleModelId: abracadabra.id,
      sizeValue: "8",
      sortOrder: 10,
      totalQty: 5,
    });
    const six = await createVariant(db, {
      articleModelId: zorro.id,
      sizeValue: "6",
      sortOrder: 10,
      totalQty: 5,
    });
    const twelve = await createVariant(db, {
      articleModelId: abracadabra.id,
      sizeValue: "12",
      sortOrder: 30,
      totalQty: 5,
    });
    await createReservation(db, coach.id, {
      lines: [
        { variantId: ten.id, quantity: 1 },
        { variantId: eight.id, quantity: 1 },
        { variantId: six.id, quantity: 1 },
        { variantId: twelve.id, quantity: 1 },
      ],
    });

    const [listed] = await listMyReservations(db, { coachId: coach.id });

    // The same article reads the same way here as on the catalogue screen:
    // model name first, then the variant's sort order. The label is only
    // the last tiebreaker, because « 10 ans » sorts before « 8 ans » as
    // text.
    expect(
      listed?.lines.map(
        ({ articleModelName, label }) => `${articleModelName} — ${label}`,
      ),
    ).toEqual([
      "Abracadabra d'exemple — 8 ans",
      "Abracadabra d'exemple — 12 ans",
      "Zorro d'exemple — 6 ans",
      "Zorro d'exemple — 10 ans",
    ]);
  });

  test("orders two lines of one sort order by the list's rank, not the label", async () => {
    const coach = await createCoach(db);
    // Both share a sort order, and « 10 ans » sorts before « 7 ans » as text:
    // the list's rank decides.
    const ten = await createVariant(db, {
      sizeType: "AGE",
      sizeValue: "10",
      sortOrder: 0,
      totalQty: 2,
    });
    const seven = await createVariant(db, {
      sizeType: "AGE",
      sizeValue: "7",
      sortOrder: 0,
      totalQty: 2,
    });
    await createReservation(db, coach.id, {
      lines: [
        { variantId: ten.id, quantity: 1 },
        { variantId: seven.id, quantity: 1 },
      ],
    });

    const [listed] = await listMyReservations(db, { coachId: coach.id });

    expect(listed?.lines.map(({ label }) => label)).toEqual([
      "7 ans",
      "10 ans",
    ]);
  });
});

describe("cancelling a reservation", () => {
  test("puts the open lines' stock back, and cancels even when booking is closed", async () => {
    const coach = await createCoach(db);
    const first = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "XS", totalQty: 3 });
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
    const first = await createVariant(db, { sizeValue: "M", totalQty: 4 });
    const second = await createVariant(db, { sizeValue: "L", totalQty: 4 });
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
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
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
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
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
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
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
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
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
    const first = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "XS", totalQty: 3 });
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
    const first = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "XS", totalQty: 3 });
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

  test("another coach's reservation, or none, says not found; another reservation's line is not one of this one's", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 9 });
    const own = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const someoneElses = await createReservation(db, other.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [otherLine] = await linesOf(someoneElses.id);
    if (!otherLine) {
      throw new Error("the other reservation needs a line");
    }

    const results: RemoveMyLineResult[] = [
      // The line exists, but not on this coach's reservation: it is the
      // line that is missing, not the reservation.
      await removeLine({
        coachId: coach.id,
        reservationId: own.id,
        lineId: otherLine.id,
      }),
      // A line that exists nowhere, on the coach's own reservation.
      await removeLine({
        coachId: coach.id,
        reservationId: own.id,
        lineId: randomUUID(),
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
      { status: "line-not-found" },
      { status: "line-not-found" },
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

  test("a refused removal changes nothing on the reservation, not even its date", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const first = await createVariant(db, { sizeValue: "M", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "L", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [
        { variantId: first.id, quantity: 1 },
        { variantId: second.id, quantity: 1 },
      ],
    });
    const someoneElses = await createReservation(db, other.id, {
      lines: [{ variantId: second.id, quantity: 1 }],
    });
    const lines = await linesOf(reservation.id);
    const removedLine = lines.find(({ variantId }) => variantId === first.id);
    const [otherLine] = await linesOf(someoneElses.id);
    if (!removedLine || !otherLine) {
      throw new Error("both reservations need their lines");
    }
    const input = {
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: removedLine.id,
    };

    // A removal that lands moves the date; the two refusals that follow
    // must not, although each took the reservation's lock.
    expect(await removeLine(input)).toEqual({
      status: "removed",
      cancelled: false,
    });
    const before = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    // Past the millisecond the successful removal wrote, so a refusal that
    // wrongly stamped the row would show.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const refused: RemoveMyLineResult[] = [
      await removeLine(input),
      await removeLine({
        coachId: coach.id,
        reservationId: reservation.id,
        lineId: otherLine.id,
      }),
    ];

    expect(refused).toEqual([
      { status: "already-removed" },
      { status: "line-not-found" },
    ]);
    const after = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("is refused once the reservation is no longer RESERVED", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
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

describe("changing a line's quantity", () => {
  test("lowering returns the difference to the stock, whatever the window says", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      teamName: "Poussines — pirates",
      lines: [{ variantId: variant.id, quantity: 3 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    // Booking has been over for an hour: a lowering is still allowed
    // (docs/DECISIONS.md, 010 and 062).
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 7_200_000),
        closesAt: new Date(Date.now() - 3_600_000),
      },
    });

    const result = await changeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 1,
    });

    expect(result).toEqual({ status: "changed" });
    // 5 - 3 booked, +2 back: 4.
    expect(await availableOf(variant.id)).toBe(4);
    expect((await linesOf(reservation.id))[0]?.quantity).toBe(1);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("raising books the difference while booking is open", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    await openBooking();

    const result = await changeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 4,
    });

    expect(result).toEqual({ status: "changed" });
    expect(await availableOf(variant.id)).toBe(1);
    expect((await linesOf(reservation.id))[0]?.quantity).toBe(4);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("raising to exactly what is left books it all", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "M", totalQty: 4 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    await openBooking();

    const result = await changeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 4,
    });

    expect(result).toEqual({ status: "changed" });
    expect(await availableOf(variant.id)).toBe(0);
  });

  test("raising is refused once booking is closed, and nothing changes", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    // No window at all, and one closed by hand: a raise meets the same
    // answer a confirmation would.
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 60_000),
        closesAt: new Date(Date.now() + 3_600_000),
        closedAt: new Date(),
      },
    });

    const result = await changeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 3,
    });

    expect(result).toEqual({ status: "window-closed" });
    expect(await availableOf(variant.id)).toBe(3);
    expect((await linesOf(reservation.id))[0]?.quantity).toBe(2);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("raising is refused when the coach's link to the team is gone, or the team is deactivated", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      teamName: "Équipe détachée",
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    await openBooking();
    const input = {
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 2,
    };

    // The link is gone: the raise is refused as a confirmation would be
    // (docs/DECISIONS.md, 034).
    await db.team.update({
      where: { id: reservation.teamId },
      data: { coaches: { disconnect: [{ id: coach.id }] } },
    });
    const detached = await changeLine(input);
    await db.team.update({
      where: { id: reservation.teamId },
      data: { coaches: { connect: [{ id: coach.id }] } },
    });

    // The team is deactivated.
    await db.team.update({
      where: { id: reservation.teamId },
      data: { deactivatedAt: new Date() },
    });
    const deactivated = await changeLine(input);

    expect(detached).toEqual({ status: "team-unavailable" });
    expect(deactivated).toEqual({ status: "team-unavailable" });
    expect(await availableOf(variant.id)).toBe(4);
    expect((await linesOf(reservation.id))[0]?.quantity).toBe(1);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("raising is refused when the article is archived, model or variant", async () => {
    const coach = await createCoach(db);
    const model = await createArticleModel(db, { name: "Jupe d'exemple" });
    const variant = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "S",
      totalQty: 5,
    });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    await openBooking();
    const input = {
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 2,
    };

    // The model is archived: no variant of it can be booked again.
    await db.articleModel.update({
      where: { id: model.id },
      data: { archivedAt: new Date() },
    });
    const modelArchived = await changeLine(input);
    await db.articleModel.update({
      where: { id: model.id },
      data: { archivedAt: null },
    });

    // The variant alone is archived.
    await db.variant.update({
      where: { id: variant.id },
      data: { archivedAt: new Date() },
    });
    const variantArchived = await changeLine(input);

    expect(modelArchived).toEqual({ status: "archived" });
    expect(variantArchived).toEqual({ status: "archived" });
    expect(await availableOf(variant.id)).toBe(4);
    expect((await linesOf(reservation.id))[0]?.quantity).toBe(1);
  });

  test("raising is refused when the stock is short", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    // Someone else holds the rest: only 1 piece is left.
    await createReservation(db, other.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    await openBooking();

    const result = await changeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 4,
    });

    expect(result).toEqual({ status: "short" });
    expect(await availableOf(variant.id)).toBe(1);
    expect((await linesOf(reservation.id))[0]?.quantity).toBe(2);
    expect(await statusOf(reservation.id)).toBe("RESERVED");
  });

  test("a quantity the line already holds changes nothing, not even its date", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    await openBooking();

    const result = await changeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 2,
    });

    expect(result).toEqual({ status: "unchanged" });
    expect(await availableOf(variant.id)).toBe(3);
    expect((await linesOf(reservation.id))[0]?.quantity).toBe(2);
    const after = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    // No change landed: the row's clock never moved either.
    expect(after.updatedAt).toEqual(reservation.updatedAt);
  });

  test("a refused raise changes nothing on the reservation, not even its date", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [line] = await linesOf(reservation.id);
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    // A raise that lands moves the date; the refusals that follow must not,
    // although each took the reservation's lock.
    await openBooking();
    const raised = await changeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 3,
    });
    const before = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    // Past the millisecond the successful change wrote, so a refusal that
    // wrongly stamped the row would show.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await db.bookingWindow.update({
      where: { id: 1 },
      data: { closedAt: new Date() },
    });
    const refused = await changeLine({
      coachId: coach.id,
      reservationId: reservation.id,
      lineId: line.id,
      quantity: 4,
    });

    expect(raised).toEqual({ status: "changed" });
    expect(refused).toEqual({ status: "window-closed" });
    const after = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect((await linesOf(reservation.id))[0]?.quantity).toBe(3);
  });

  test("another coach's reservation, or none, says not found; a line of another reservation is not one of this one's", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 9 });
    const own = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 1 }],
    });
    const someoneElses = await createReservation(db, other.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const [otherLine] = await linesOf(someoneElses.id);
    if (!otherLine) {
      throw new Error("the other reservation needs a line");
    }
    const [ownLine] = await linesOf(own.id);
    if (!ownLine) {
      throw new Error("the own reservation needs a line");
    }
    await openBooking();

    const results: ChangeMyLineResult[] = [
      // The line exists, but not on this coach's reservation.
      await changeLine({
        coachId: coach.id,
        reservationId: own.id,
        lineId: otherLine.id,
        quantity: 2,
      }),
      // A line that exists nowhere, on the coach's own reservation.
      await changeLine({
        coachId: coach.id,
        reservationId: own.id,
        lineId: randomUUID(),
        quantity: 2,
      }),
      // The reservation exists, but it is not this coach's.
      await changeLine({
        coachId: coach.id,
        reservationId: someoneElses.id,
        lineId: otherLine.id,
        quantity: 3,
      }),
      await changeLine({
        coachId: coach.id,
        reservationId: randomUUID(),
        lineId: randomUUID(),
        quantity: 2,
      }),
    ];

    expect(results).toEqual([
      { status: "line-not-found" },
      { status: "line-not-found" },
      { status: "not-found" },
      { status: "not-found" },
    ]);
    expect(await availableOf(variant.id)).toBe(6);
    expect((await linesOf(own.id))[0]?.quantity).toBe(1);
    expect((await linesOf(someoneElses.id))[0]?.quantity).toBe(2);
  });

  test("a line already removed cannot change, and a change is refused once the reservation is no longer RESERVED", async () => {
    const coach = await createCoach(db);
    const first = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "M", totalQty: 5 });
    // Two lines, so removing the first leaves the reservation RESERVED.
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
      quantity: 1,
    };
    await removeLine(input);

    const removed = await changeLine(input);
    await cancel({ coachId: coach.id, reservationId: reservation.id });
    const cancelled = await changeLine(input);

    expect(removed).toEqual({ status: "already-removed" });
    expect(cancelled).toEqual({ status: "not-reserved" });
    // The removal put its stock back; the changes added nothing. The second
    // line's piece came back with the cancel.
    expect(await availableOf(first.id)).toBe(5);
    expect(await availableOf(second.id)).toBe(5);
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
  });
});

describe("the coach's reservation pages", () => {
  test("defaults to the open tab, keeps the closed one, and ignores an old search", () => {
    expect(parseMyReservationFilters({})).toEqual({ tab: "current" });
    expect(parseMyReservationFilters({ tab: "past" })).toEqual({ tab: "past" });
    // The search left the screen (docs/DECISIONS.md, 060): an address that
    // still carries `q` opens the full list of its tab.
    expect(parseMyReservationFilters({ tab: "bogus", q: "  tutu  " })).toEqual({
      tab: "current",
    });
  });

  test("reads two at a time, newest first, without a duplicate", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    for (const name of ["Équipe A", "Équipe B", "Équipe C"]) {
      await createReservation(db, coach.id, { teamName: name });
    }
    await createReservation(db, other.id, { teamName: "Autre équipe" });

    const filters = parseMyReservationFilters({});
    const first = await readMyReservationsPages(
      db,
      { coachId: coach.id },
      filters,
      1,
      null,
      2,
    );
    expect(first.items).toHaveLength(2);
    const cursor = decodePageCursor(first.nextCursor, 1);
    expect(cursor).not.toBeNull();

    const second = await readMyReservationsPages(
      db,
      { coachId: coach.id },
      filters,
      1,
      cursor,
      2,
    );
    expect(second.items).toHaveLength(1);
    const downloaded = [...first.items, ...second.items].map(({ id }) => id);
    expect(new Set(downloaded).size).toBe(3);
    expect(downloaded.every((id) => id !== other.id)).toBe(true);
  });

  test("pages every reservation once on a connection whose TimeZone is not UTC", async () => {
    const coach = await createCoach(db);
    const reservations = [];
    for (const [index, teamName] of [
      "Équipe A",
      "Équipe B",
      "Équipe C",
    ].entries()) {
      const reservation = await createReservation(db, coach.id, { teamName });
      await db.reservation.update({
        where: { id: reservation.id },
        data: {
          createdAt: new Date(Date.UTC(2026, 0, 1, 10, -index * 10)),
        },
      });
      reservations.push(reservation);
    }
    const filters = parseMyReservationFilters({});

    // The cursor must name the same instant whatever the connection's
    // TimeZone: a session set to Paris must not shift the comparison and
    // skip a reservation between two pages.
    const { downloaded, firstPageCursor } = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL TimeZone = 'Europe/Paris'`;
        const ids: string[] = [];
        let cursor: PageCursor | null = null;
        let firstPageCursor: PageCursor | null = null;
        do {
          const page = await readMyReservationsPages(
            tx,
            { coachId: coach.id },
            filters,
            1,
            cursor,
            2,
          );
          ids.push(...page.items.map(({ id }) => id));
          cursor = decodePageCursor(page.nextCursor, 1);
          firstPageCursor ??= cursor;
        } while (cursor !== null);
        return { downloaded: ids, firstPageCursor };
      },
    );

    expect(downloaded).toHaveLength(reservations.length);
    expect(new Set(downloaded)).toEqual(
      new Set(reservations.map(({ id }) => id)),
    );
    expect(firstPageCursor?.key[0]).toEqual(
      new Date(Date.UTC(2026, 0, 1, 9, 50)),
    );
  });

  test("splits the tabs by status", async () => {
    const coach = await createCoach(db);
    const first = await createReservation(db, coach.id, {
      teamName: "Poussines pirates",
    });
    const second = await createReservation(db, coach.id, {
      teamName: "Benjamins acros",
    });
    await db.reservation.update({
      where: { id: second.id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    const checkedOut = await createReservation(db, coach.id, {
      teamName: "Minimes sorties",
    });
    const admin = await createCoach(db);
    await db.reservation.update({
      where: { id: checkedOut.id },
      data: {
        status: "CHECKED_OUT",
        checkedOutAt: new Date(),
        checkedOutById: admin.id,
      },
    });
    const returned = await createReservation(db, coach.id, {
      teamName: "Benjamins rendus",
    });
    await db.reservation.update({
      where: { id: returned.id },
      data: {
        status: "RETURNED",
        checkedOutAt: new Date(),
        checkedOutById: admin.id,
        returnedAt: new Date(),
        returnedById: admin.id,
      },
    });

    const current = await readMyReservationsPages(
      db,
      { coachId: coach.id },
      parseMyReservationFilters({ tab: "current" }),
    );
    expect(new Set(current.items.map(({ id }) => id))).toEqual(
      new Set([first.id, checkedOut.id]),
    );

    const past = await readMyReservationsPages(
      db,
      { coachId: coach.id },
      parseMyReservationFilters({ tab: "past" }),
    );
    expect(new Set(past.items.map(({ id }) => id))).toEqual(
      new Set([second.id, returned.id]),
    );
  });

  test("counts each tab", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    for (const name of ["Poussines une", "Poussines deux"]) {
      await createReservation(db, coach.id, { teamName: name });
    }
    const cancelled = await createReservation(db, coach.id, {
      teamName: "Poussines annulée",
    });
    await db.reservation.update({
      where: { id: cancelled.id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    await createReservation(db, coach.id, { teamName: "Minimes" });
    await createReservation(db, other.id, { teamName: "Poussines autre" });

    expect(await countMyReservations(db, { coachId: coach.id })).toEqual({
      current: 3,
      past: 1,
    });
  });

  test("the past tab keeps its own pages", async () => {
    const coach = await createCoach(db);
    for (const name of ["Annulée A", "Annulée B", "Annulée C"]) {
      const reservation = await createReservation(db, coach.id, {
        teamName: name,
      });
      await db.reservation.update({
        where: { id: reservation.id },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
    }
    await createReservation(db, coach.id, { teamName: "En cours" });

    const filters = parseMyReservationFilters({ tab: "past" });
    const first = await readMyReservationsPages(
      db,
      { coachId: coach.id },
      filters,
      1,
      null,
      2,
    );
    expect(first.items).toHaveLength(2);
    const cursor = decodePageCursor(first.nextCursor, 1);
    expect(cursor).not.toBeNull();
    const second = await readMyReservationsPages(
      db,
      { coachId: coach.id },
      filters,
      1,
      cursor,
      2,
    );
    expect(second.items).toHaveLength(1);
    expect(
      new Set([...first.items, ...second.items].map(({ id }) => id)).size,
    ).toBe(3);
  });
});

describe("the home screen's reservations", () => {
  test("counts and shows only the coach's reservations in progress, newest first", async () => {
    const coach = await createCoach(db);
    const other = await createCoach(db);
    const model = await createArticleModel(db, { name: "Tutu du gala" });
    const variant = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "7",
      totalQty: 10,
    });
    const lines = [{ variantId: variant.id, quantity: 2 }];

    // A settled reservation is history: it is not in progress.
    const returned = await createReservation(db, coach.id, {
      teamName: "Poussines rendues",
      lines,
    });
    await db.reservation.update({
      where: { id: returned.id },
      data: {
        status: "RETURNED",
        checkedOutAt: new Date(),
        checkedOutById: coach.id,
        returnedAt: new Date(),
        returnedById: coach.id,
      },
    });
    const reserved = await createReservation(db, coach.id, {
      teamName: "Poussines réservées",
      lines,
    });
    const checkedOut = await createReservation(db, coach.id, {
      teamName: "Minimes sorties",
      lines,
    });
    await db.reservation.update({
      where: { id: checkedOut.id },
      data: {
        status: "CHECKED_OUT",
        checkedOutAt: new Date(),
        checkedOutById: coach.id,
        // Older than the reserved one, so the order is proven.
        createdAt: new Date(Date.now() - 60_000),
      },
    });
    // Another coach's reservation is never read, even though it is in
    // progress.
    await createReservation(db, other.id, {
      teamName: "Benjamins d'une autre",
      lines,
    });

    const home = await readMyReservationsHome(db, { coachId: coach.id });

    expect(home.inProgress).toBe(2);
    expect(home.items.map(({ id }) => id)).toEqual([
      reserved.id,
      checkedOut.id,
    ]);
    expect(home.items[0]?.lines).toEqual([
      expect.objectContaining({
        articleModelName: "Tutu du gala",
        label: "7 ans",
        quantity: 2,
      }),
    ]);
  });

  test("counts every reservation in progress but shows the three most recent", async () => {
    const coach = await createCoach(db);
    const variant = await createVariant(db, { sizeValue: "8", totalQty: 10 });
    const created: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const reservation = await createReservation(db, coach.id, {
        teamName: `Équipe ${index}`,
        lines: [{ variantId: variant.id, quantity: 1 }],
      });
      await db.reservation.update({
        where: { id: reservation.id },
        data: { createdAt: new Date(Date.now() - (4 - index) * 60_000) },
      });
      created.push(reservation.id);
    }

    const home = await readMyReservationsHome(db, { coachId: coach.id });
    expect(home.inProgress).toBe(5);
    expect(home.items.map(({ id }) => id)).toEqual(
      created.slice().reverse().slice(0, 3),
    );
  });

  test("has the partial index the home query reads", async () => {
    const indexes = await db.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef::text AS indexdef
      FROM pg_indexes
      WHERE schemaname = current_schema()
        AND indexname = 'Reservation_home_in_progress_idx'`;

    expect(indexes).toHaveLength(1);
    expect(indexes[0]?.indexdef).toContain('"coachId"');
    expect(indexes[0]?.indexdef).toContain("WHERE");
    expect(indexes[0]?.indexdef).toContain("CHECKED_OUT");
  });
});
