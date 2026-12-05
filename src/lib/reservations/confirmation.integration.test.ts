// The reservation engine on a real PostgreSQL: what it books, what it
// refuses, the submission id, and the locks that an admin's change waits for
// ("Stock rules" in docs/TECHNICAL_PLAN.md; docs/DECISIONS.md, 006, 007, 028).
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { setBookingClosed } from "@/lib/booking/booking-window";
import { db } from "@/lib/core/db";
import {
  type ConfirmBasketOutcome,
  confirmBasket,
} from "@/lib/reservations/confirmation";
import {
  createCoach,
  createCostumeModel,
  createTeam,
  createVariant,
} from "../../../tests/support/costume-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

// What the Server Action does: confirmation is one transaction (stock rule 3).
const confirm = (input: Parameters<typeof confirmBasket>[1]) =>
  db.$transaction((tx) => confirmBasket(tx, input));

// Find callbacks that TypeScript can narrow with.
const isBooked = (
  outcome: ConfirmBasketOutcome,
): outcome is Extract<ConfirmBasketOutcome, { status: "booked" }> =>
  outcome.status === "booked";

const isAlreadyBooked = (
  outcome: ConfirmBasketOutcome,
): outcome is Extract<ConfirmBasketOutcome, { status: "already-booked" }> =>
  outcome.status === "already-booked";

type WindowValues = {
  opensAt?: Date;
  closesAt?: Date;
  closedAt?: Date | null;
};

async function openWindow(values: WindowValues = {}) {
  const now = Date.now();
  await db.bookingWindow.create({
    data: {
      opensAt: values.opensAt ?? new Date(now - 60_000),
      closesAt: values.closesAt ?? new Date(now + 60_000),
      closedAt: values.closedAt ?? null,
    },
  });
}

const availableOf = async (id: string) =>
  (await db.variant.findUniqueOrThrow({ where: { id } })).availableQty;

const reservationCount = () => db.reservation.count();

// PostgreSQL reports a lock wait in pg_stat_activity: the change really is
// blocked, not only slower.
async function untilRequestsWait(count: number) {
  await expect
    .poll(async () => {
      const [row] = await db.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      return row?.waiting;
    })
    .toBe(count);
}

async function basketReady(teamName = "Équipe d'exemple") {
  await openWindow();
  const coach = await createCoach(db);
  const team = await createTeam(db, { name: teamName, coachIds: [coach.id] });
  return { coach: { ...coach, teamId: team.id }, team };
}

const inputOf = (
  coach: { id: string; teamId: string },
  lines: { variantId: string; quantity: number }[],
) => ({
  coachId: coach.id,
  teamId: coach.teamId,
  submissionId: randomUUID(),
  lines,
});

describe("the account's team", () => {
  test("an admin linked to a team books for it", async () => {
    await openWindow();
    const admin = await db.user.create({
      data: {
        name: "Alex Exemple",
        email: `admin-${randomUUID()}@example.com`,
        role: "ADMIN",
      },
    });
    const team = await createTeam(db, {
      name: "Équipe d'exemple",
      coachIds: [admin.id],
    });
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });

    const outcome = await confirm({
      coachId: admin.id,
      teamId: team.id,
      submissionId: randomUUID(),
      lines: [{ variantId: variant.id, quantity: 1 }],
    });

    expect(outcome.status).toBe("booked");
    if (outcome.status !== "booked") {
      throw new Error("the admin's confirmation did not book");
    }
    expect(
      await db.reservation.findUniqueOrThrow({
        where: { id: outcome.reservationId },
      }),
    ).toMatchObject({
      coachId: admin.id,
      teamId: team.id,
      teamName: team.name,
    });
  });

  test("an admin books nothing for a team they are not linked to", async () => {
    await openWindow();
    const admin = await db.user.create({
      data: {
        name: "Alex Exemple",
        email: `admin-${randomUUID()}@example.com`,
        role: "ADMIN",
      },
    });
    const team = await createTeam(db, { name: "Équipe d'exemple" });
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });

    expect(
      await confirm({
        coachId: admin.id,
        teamId: team.id,
        submissionId: randomUUID(),
        lines: [{ variantId: variant.id, quantity: 1 }],
      }),
    ).toEqual({ status: "team-unavailable" });
    expect(await reservationCount()).toBe(0);
    expect(await availableOf(variant.id)).toBe(5);
  });
});

describe("what a confirmation books", () => {
  test("books every line and stores the reservation with its answer", async () => {
    const { coach } = await basketReady();
    const first = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "XS", totalQty: 3 });
    const labelOf = new Map([
      [first.id, "7 ans"],
      [second.id, "XS"],
    ]);
    // Make the basket's order the opposite of the booking order, by variant
    // id (stock rule 4): the answer still follows the basket's order.
    const [low, high] =
      first.id < second.id ? [first, second] : [second, first];
    const lines = [
      { variantId: high.id, quantity: 1 },
      { variantId: low.id, quantity: 2 },
    ];

    const outcome = await confirm(inputOf(coach, lines));

    expect(outcome).toEqual({
      status: "booked",
      reservationId: expect.any(String),
      lines: lines.map(({ variantId, quantity }) => ({
        status: "booked",
        variantId,
        label: labelOf.get(variantId),
        quantity,
      })),
    });
    if (outcome.status !== "booked") {
      throw new Error("the confirmation did not book");
    }

    const reservation = await db.reservation.findUniqueOrThrow({
      where: { id: outcome.reservationId },
      include: { lines: true },
    });
    expect(reservation).toMatchObject({
      coachId: coach.id,
      teamName: "Équipe d'exemple",
      status: "RESERVED",
      confirmationResult: { lines: outcome.lines },
    });
    expect(
      reservation.lines
        .map(({ variantId, quantity }) => ({ variantId, quantity }))
        .sort((a, b) => a.variantId.localeCompare(b.variantId)),
    ).toEqual(
      [...lines].sort((a, b) => a.variantId.localeCompare(b.variantId)),
    );

    expect(await availableOf(first.id)).toBe(3);
    expect(await availableOf(second.id)).toBe(2);
  });

  test("stores the team's name at booking time, and keeps it when the team is renamed", async () => {
    const { coach, team } = await basketReady("Poussines — pirates");
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });

    const outcome = await confirm(
      inputOf(coach, [{ variantId: variant.id, quantity: 1 }]),
    );
    if (outcome.status !== "booked") {
      throw new Error("the confirmation did not book");
    }
    await db.team.update({
      where: { id: team.id },
      data: { name: "Poussines — étoiles" },
    });

    const reservation = await db.reservation.findUniqueOrThrow({
      where: { id: outcome.reservationId },
    });
    expect(reservation.teamId).toBe(team.id);
    expect(reservation.teamName).toBe("Poussines — pirates");
  });

  test("a booked line carries the screens' size label", async () => {
    const { coach } = await basketReady();
    const variant = await createVariant(db, {
      sizeType: "AGE",
      sizeValue: "7",
      totalQty: 2,
    });

    const outcome = await confirm(
      inputOf(coach, [{ variantId: variant.id, quantity: 1 }]),
    );
    if (outcome.status !== "booked") {
      throw new Error("the confirmation did not book");
    }

    expect(outcome.lines[0]).toMatchObject({
      status: "booked",
      label: "7 ans",
    });
  });

  test("a short line is not booked at all, and the result says what is left", async () => {
    const { coach } = await basketReady();
    const short = await createVariant(db, {
      sizeValue: "7",
      totalQty: 4,
      availableQty: 2,
    });
    const enough = await createVariant(db, { sizeValue: "XS", totalQty: 5 });

    const outcome = await confirm(
      inputOf(coach, [
        { variantId: short.id, quantity: 3 },
        { variantId: enough.id, quantity: 1 },
      ]),
    );

    expect(outcome.status).toBe("booked");
    if (outcome.status !== "booked") {
      throw new Error("the confirmation did not book");
    }
    expect(outcome.lines).toEqual([
      {
        status: "short",
        variantId: short.id,
        label: "7 ans",
        requested: 3,
        available: 2,
      },
      {
        status: "booked",
        variantId: enough.id,
        label: "XS",
        quantity: 1,
      },
    ]);
    // The short line took no stock, and only the booked line is stored.
    expect(await availableOf(short.id)).toBe(2);
    expect(await availableOf(enough.id)).toBe(4);
    const reservation = await db.reservation.findUniqueOrThrow({
      where: { id: outcome.reservationId },
      include: { lines: true },
    });
    expect(reservation.lines).toHaveLength(1);
    expect(reservation.lines[0]).toMatchObject({
      variantId: enough.id,
      quantity: 1,
    });
    expect(reservation.confirmationResult).toEqual({ lines: outcome.lines });
  });

  test("an archived variant, and one of an archived model, are not booked", async () => {
    const { coach } = await basketReady();
    const archived = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    await db.variant.update({
      where: { id: archived.id },
      data: { archivedAt: new Date() },
    });
    const model = await createCostumeModel(db);
    const ofArchivedModel = await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "M",
      totalQty: 5,
    });
    await db.costumeModel.update({
      where: { id: model.id },
      data: { archivedAt: new Date() },
    });

    const outcome = await confirm(
      inputOf(coach, [
        { variantId: archived.id, quantity: 1 },
        { variantId: ofArchivedModel.id, quantity: 1 },
      ]),
    );

    expect(outcome).toEqual({
      status: "nothing-booked",
      lines: [
        { status: "archived", variantId: archived.id, label: "S" },
        { status: "archived", variantId: ofArchivedModel.id, label: "M" },
      ],
    });
    expect(await reservationCount()).toBe(0);
    expect(await availableOf(archived.id)).toBe(5);
    expect(await availableOf(ofArchivedModel.id)).toBe(5);
  });

  test("a variant that no longer exists is not booked", async () => {
    const { coach } = await basketReady();
    const gone = randomUUID();
    const enough = await createVariant(db, { sizeValue: "XS", totalQty: 5 });

    const outcome = await confirm(
      inputOf(coach, [
        { variantId: gone, quantity: 1 },
        { variantId: enough.id, quantity: 1 },
      ]),
    );

    expect(outcome.status).toBe("booked");
    if (outcome.status !== "booked") {
      throw new Error("the confirmation did not book");
    }
    expect(outcome.lines).toEqual([
      { status: "not-found", variantId: gone },
      {
        status: "booked",
        variantId: enough.id,
        label: "XS",
        quantity: 1,
      },
    ]);
    const reservation = await db.reservation.findUniqueOrThrow({
      where: { id: outcome.reservationId },
      include: { lines: true },
    });
    expect(reservation.lines).toHaveLength(1);
  });

  test("if nothing can be booked, no reservation is created", async () => {
    const { coach } = await basketReady();
    const emptyStock = await createVariant(db, {
      sizeValue: "7",
      totalQty: 4,
      availableQty: 0,
    });
    const model = await createCostumeModel(db);
    const ofArchivedModel = await createVariant(db, {
      costumeModelId: model.id,
      sizeValue: "M",
      totalQty: 5,
    });
    await db.costumeModel.update({
      where: { id: model.id },
      data: { archivedAt: new Date() },
    });

    const outcome = await confirm(
      inputOf(coach, [
        { variantId: emptyStock.id, quantity: 1 },
        { variantId: ofArchivedModel.id, quantity: 2 },
      ]),
    );

    expect(outcome).toEqual({
      status: "nothing-booked",
      lines: [
        {
          status: "short",
          variantId: emptyStock.id,
          label: "7 ans",
          requested: 1,
          available: 0,
        },
        { status: "archived", variantId: ofArchivedModel.id, label: "M" },
      ],
    });
    expect(await reservationCount()).toBe(0);
    expect(await availableOf(emptyStock.id)).toBe(0);
    expect(await availableOf(ofArchivedModel.id)).toBe(5);
  });
});

describe("one reservation per submission id", () => {
  test("a repeated submission id returns the stored answer, and takes no stock", async () => {
    const { coach } = await basketReady();
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const submissionId = randomUUID();
    const base = {
      coachId: coach.id,
      teamId: coach.teamId,
      submissionId,
    };

    const first = await confirm({
      ...base,
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    if (first.status !== "booked") {
      throw new Error("the first confirmation did not book");
    }

    // The phone retries with a basket that has changed since: the first
    // answer comes back (stock rule 5).
    const repeat = await confirm({
      ...base,
      lines: [{ variantId: variant.id, quantity: 3 }],
    });

    expect(repeat.status).toBe("already-booked");
    if (repeat.status !== "already-booked") {
      throw new Error("the repeat booked again");
    }
    expect(repeat.reservationId).toBe(first.reservationId);
    expect(repeat.lines).toEqual(first.lines);
    expect(await availableOf(variant.id)).toBe(3);
    expect(await reservationCount()).toBe(1);
  });

  test("a submission that booked nothing stores nothing, and may be tried again", async () => {
    const { coach } = await basketReady();
    const variant = await createVariant(db, {
      sizeValue: "7",
      totalQty: 4,
      availableQty: 2,
    });
    const submissionId = randomUUID();
    const base = {
      coachId: coach.id,
      teamId: coach.teamId,
      submissionId,
    };

    const first = await confirm({
      ...base,
      lines: [{ variantId: variant.id, quantity: 3 }],
    });
    expect(first.status).toBe("nothing-booked");
    expect(await reservationCount()).toBe(0);

    // The coach lowers the quantity and sends the same submission id again.
    const second = await confirm({
      ...base,
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    expect(second.status).toBe("booked");
    expect(await reservationCount()).toBe(1);
    expect(await availableOf(variant.id)).toBe(0);
  });

  test("two calls at the same moment book once, and the twin never says all is short", async () => {
    const { coach } = await basketReady();
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 4 });
    const input = inputOf(coach, [{ variantId: variant.id, quantity: 4 }]);

    const outcomes = await Promise.all([confirm(input), confirm(input)]);

    expect(outcomes.map(({ status }) => status).sort()).toEqual([
      "already-booked",
      "booked",
    ]);
    const booked = outcomes.find(isBooked);
    const twin = outcomes.find(isAlreadyBooked);
    expect(twin?.lines).toEqual(booked?.lines);
    expect(await availableOf(variant.id)).toBe(0);
    expect(await reservationCount()).toBe(1);
  });

  test("a twin waits for the first call before either touches stock", async () => {
    const { coach } = await basketReady();
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 4 });
    const input = inputOf(coach, [{ variantId: variant.id, quantity: 4 }]);
    let twin: ReturnType<typeof confirm> | undefined;

    // The first confirmation holds everything and has not committed: the twin
    // must wait for it, not read the stock it has taken.
    await db.$transaction(
      async (tx) => {
        await confirmBasket(tx, input);
        twin = confirm(input);
        await untilRequestsWait(1);
      },
      { timeout: 15_000 },
    );

    const outcome = await twin;
    if (!outcome) {
      throw new Error("the twin never ran");
    }
    if (outcome.status !== "already-booked") {
      throw new Error("the twin did not get the stored answer");
    }
    expect(outcome.lines).toEqual([
      {
        status: "booked",
        variantId: variant.id,
        label: "7 ans",
        quantity: 4,
      },
    ]);
    expect(await availableOf(variant.id)).toBe(0);
    expect(await reservationCount()).toBe(1);
  });
});

describe("the booking window", () => {
  test.each([
    ["nothing has been set", null, "not-configured"],
    [
      "booking has not opened",
      { opensAt: new Date(Date.now() + 60_000) },
      "not-open",
    ],
    [
      "the closing date has passed",
      {
        opensAt: new Date(Date.now() - 120_000),
        closesAt: new Date(Date.now() - 60_000),
      },
      "closed",
    ],
    ["an admin has closed booking", { closedAt: new Date() }, "closed"],
  ])("%s: nothing is booked", async (_name, row, state) => {
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: `Équipe ${randomUUID()}`,
      coachIds: [coach.id],
    });
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    if (row) {
      await openWindow(row);
    }

    const outcome = await confirm(
      inputOf({ ...coach, teamId: team.id }, [
        { variantId: variant.id, quantity: 1 },
      ]),
    );

    expect(outcome.status).toBe("window-closed");
    if (outcome.status !== "window-closed") {
      throw new Error("the confirmation booked outside the window");
    }
    expect(outcome.window.state).toBe(state);
    expect(await reservationCount()).toBe(0);
    expect(await availableOf(variant.id)).toBe(5);
  });

  test("a confirmation that began inside the window but waited past the closing date does not book", async () => {
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: `Équipe ${randomUUID()}`,
      coachIds: [coach.id],
    });
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const submissionId = randomUUID();
    const input = {
      coachId: coach.id,
      teamId: team.id,
      submissionId,
      lines: [{ variantId: variant.id, quantity: 1 }],
    };
    await openWindow({ closesAt: new Date(Date.now() + 2_000) });
    let confirmation: ReturnType<typeof confirm> | undefined;

    // The confirmation starts while the window is open but is held at the
    // advisory lock of its coach and submission id, released only once the
    // closing date has passed: its decision must use the time after the wait,
    // not the time its transaction began.
    await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${coach.id} || ':' || ${submissionId}::text, 0))`;
        confirmation = confirm(input);
        await untilRequestsWait(1);
        await new Promise((resolve) => setTimeout(resolve, 2_500));
      },
      { timeout: 15_000 },
    );

    const outcome = await confirmation;
    if (!outcome) {
      throw new Error("the confirmation never ran");
    }
    if (outcome.status !== "window-closed") {
      throw new Error("the confirmation booked past the closing date");
    }
    expect(outcome.window.state).toBe("closed");
    expect(await reservationCount()).toBe(0);
    expect(await availableOf(variant.id)).toBe(5);
  });
});

describe("the locks an admin waits for", () => {
  test("the booking window row stays locked until the transaction ends", async () => {
    const { coach } = await basketReady();
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const input = inputOf(coach, [{ variantId: variant.id, quantity: 1 }]);
    const rollback = new Error("rollback");
    let closing: Promise<unknown> | undefined;

    await db
      .$transaction(
        async (tx) => {
          await confirmBasket(tx, input);
          closing = setBookingClosed(db, { closed: true });
          await untilRequestsWait(1);
          throw rollback;
        },
        { timeout: 15_000 },
      )
      .catch((error) => {
        if (error !== rollback) {
          throw error;
        }
      });

    expect(await closing).toEqual({ status: "closed" });
    expect(
      (await db.bookingWindow.findUniqueOrThrow({ where: { id: 1 } })).closedAt,
    ).not.toBeNull();
    // The confirmation itself was rolled back with the test transaction.
    expect(await reservationCount()).toBe(0);
  });

  test("each line's model row stays locked, so archiving waits", async () => {
    const { coach } = await basketReady();
    const first = await createVariant(db, { sizeValue: "7", totalQty: 5 });
    const second = await createVariant(db, { sizeValue: "XS", totalQty: 5 });
    const input = inputOf(coach, [
      { variantId: first.id, quantity: 1 },
      { variantId: second.id, quantity: 1 },
    ]);
    const archivedAt = new Date();
    let archiving: Promise<unknown> | undefined;

    // The archiving starts while the confirmation is in flight: it only lands
    // once the transaction ends (docs/DECISIONS.md, 028).
    await db.$transaction(
      async (tx) => {
        await confirmBasket(tx, input);
        archiving = db.$executeRaw`
            UPDATE "CostumeModel"
            SET "archivedAt" = ${archivedAt}, "updatedAt" = now()
            WHERE "id" = ${first.costumeModelId}`
          // Prisma queries are lazy: without a handler the update would reach
          // the database only once awaited, after the transaction.
          .then((count) => count);
        await untilRequestsWait(1);
      },
      { timeout: 15_000 },
    );

    await archiving;
    expect(
      (
        await db.costumeModel.findUniqueOrThrow({
          where: { id: first.costumeModelId },
        })
      ).archivedAt,
    ).toEqual(archivedAt);
    // The booking went through while it could: the archive landed after it.
    expect(await availableOf(first.id)).toBe(4);
    expect(await reservationCount()).toBe(1);
  });
});
