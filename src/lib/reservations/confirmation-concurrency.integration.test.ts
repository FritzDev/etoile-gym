// The rush the engine is for: many confirmations for the same scarce variants
// at the same moment, in different line orders, on a real PostgreSQL. No
// variant may be overbooked, no coach may be told the operation failed, and
// what was booked must match the stock removed ("Testing" in
// docs/TECHNICAL_PLAN.md; docs/DECISIONS.md, 007 and 028).
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import {
  type ConfirmBasketOutcome,
  confirmBasket,
} from "@/lib/reservations/confirmation";
import {
  createCoach,
  createTeam,
  createVariant,
} from "../../../tests/support/costume-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

// What the Server Action does: confirmation is one transaction (stock rule 3).
const confirm = (input: Parameters<typeof confirmBasket>[1]) =>
  db.$transaction((tx) => confirmBasket(tx, input));

// A find callback that TypeScript can narrow with.
const isBooked = (
  outcome: Awaited<ReturnType<typeof confirm>>,
): outcome is Extract<ConfirmBasketOutcome, { status: "booked" }> =>
  outcome.status === "booked";

async function openWindow() {
  const now = Date.now();
  await db.bookingWindow.create({
    data: {
      opensAt: new Date(now - 60_000),
      closesAt: new Date(now + 60_000),
    },
  });
}

const atOnce = <T>(count: number, request: (index: number) => Promise<T>) =>
  Promise.all(Array.from({ length: count }, (_, index) => request(index)));

describe("the rush for the same scarce variants", () => {
  test("35 confirmations in different line orders book exactly the stock", async () => {
    await openWindow();
    await db.user.createMany({
      data: Array.from({ length: 35 }, () => ({
        name: "Camille Exemple",
        email: `coach-${randomUUID()}@example.com`,
      })),
    });
    const coaches = await db.user.findMany({ select: { id: true } });
    expect(coaches).toHaveLength(35);
    // One team shared by every coach of the rush.
    const team = await createTeam(db, {
      name: `Équipe ${randomUUID()}`,
      coachIds: coaches.map(({ id }) => id),
    });
    // Three scarce variants, reached by every confirmation in the same order,
    // by variant id (stock rule 4), whatever their baskets say. Each stock is a
    // multiple of the quantity asked for it, so none is left partly stranded:
    // the variant is either emptied by whole requests or left for the next.
    const asks = [
      { quantity: 1, totalQty: 10 },
      { quantity: 2, totalQty: 8 },
      { quantity: 3, totalQty: 21 },
    ];
    const variants: Awaited<ReturnType<typeof createVariant>>[] = [];
    for (const [sortOrder, ask] of asks.entries()) {
      variants.push(
        await createVariant(db, {
          sizeValue: String(sortOrder + 2),
          sortOrder,
          totalQty: ask.totalQty,
        }),
      );
    }
    const linesOf = (reverse: boolean) => {
      const lines = asks.map(({ quantity }, index) => ({
        variantId: variants[index].id,
        quantity,
      }));
      // Every coach asks for the same quantities; the order of the lines in
      // the basket is the only difference between them.
      return reverse ? lines.reverse() : lines;
    };
    const outcomes = await atOnce(coaches.length, (index) =>
      confirm({
        coachId: coaches[index].id,
        teamId: team.id,
        submissionId: randomUUID(),
        lines: linesOf(index % 2 === 1),
      }),
    );

    // No error shown to a coach: a deadlock or a refused write would reject
    // the promise or answer "failed". What was booked matches the stock
    // removed, per variant, and nothing is overbooked: each variant is emptied
    // exactly.
    const bookedPerVariant = new Map<string, number>(
      variants.map(({ id }) => [id, 0]),
    );
    for (const [index, outcome] of outcomes.entries()) {
      if (!("lines" in outcome)) {
        throw new Error(`coach ${index} was told: ${outcome.status}`);
      }
      for (const line of outcome.lines) {
        if (line.status === "booked") {
          bookedPerVariant.set(
            line.variantId,
            (bookedPerVariant.get(line.variantId) ?? 0) + line.quantity,
          );
        }
      }
    }
    expect(Object.fromEntries(bookedPerVariant)).toEqual(
      Object.fromEntries(variants.map(({ id, totalQty }) => [id, totalQty])),
    );
    for (const { id, totalQty } of variants) {
      expect(
        await db.variant.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({ availableQty: 0, totalQty });
    }

    // The stored lines say the same as the answers, and each answer that
    // booked has its reservation.
    const linesPerVariant = new Map<string, number>(
      variants.map(({ id }) => [id, 0]),
    );
    const reservations = await db.reservation.findMany({
      include: { lines: true },
    });
    for (const reservation of reservations) {
      expect(reservation.status).toBe("RESERVED");
      for (const line of reservation.lines) {
        linesPerVariant.set(
          line.variantId,
          (linesPerVariant.get(line.variantId) ?? 0) + line.quantity,
        );
      }
    }
    expect(Object.fromEntries(linesPerVariant)).toEqual(
      Object.fromEntries(bookedPerVariant),
    );
    expect(reservations).toHaveLength(
      outcomes.filter(({ status }) => status === "booked").length,
    );
  }, 60_000);

  test("30 retries of one submission, all at the same moment, book once", async () => {
    await openWindow();
    const coach = await createCoach(db);
    const team = await createTeam(db, {
      name: `Équipe ${randomUUID()}`,
      coachIds: [coach.id],
    });
    const variant = await createVariant(db, { sizeValue: "7", totalQty: 4 });
    const submissionId = randomUUID();
    const input = {
      coachId: coach.id,
      teamId: team.id,
      submissionId,
      lines: [{ variantId: variant.id, quantity: 4 }],
    };

    const outcomes = await atOnce(30, () => confirm(input));

    // One call booked; every twin waited and got the same answer back
    // (stock rule 5), and none was told that everything was short.
    expect(outcomes.map(({ status }) => status).sort()).toEqual([
      ...Array<string>(29).fill("already-booked"),
      "booked",
    ]);
    const booked = outcomes.find(isBooked);
    if (!booked) {
      throw new Error("no retry booked");
    }
    for (const outcome of outcomes) {
      if (!("lines" in outcome)) {
        throw new Error(`a retry was refused: ${outcome.status}`);
      }
      expect(outcome.lines).toEqual(booked.lines);
    }
    expect(await db.reservation.count()).toBe(1);
    const variantAfter = await db.variant.findUniqueOrThrow({
      where: { id: variant.id },
    });
    expect(variantAfter.availableQty).toBe(0);
  }, 60_000);
});
