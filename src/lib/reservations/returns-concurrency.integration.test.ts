// The races the return rules are for: a double return, and a rush of returns
// on reservations that share variants. Stock changes once per return, and
// what each variant holds still matches its open lines ("Stock rules" in
// docs/TECHNICAL_PLAN.md, rules 4, 6 and 8; docs/DECISIONS.md, 028). On a
// real PostgreSQL.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import { checkOutReservation } from "@/lib/reservations/admin-reservations";
import { recordReturn } from "@/lib/reservations/returns";
import {
  createReservation,
  createVariant,
} from "../../../tests/support/article-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

// What the Server Actions do: each change is one transaction.
const checkOut = (input: Parameters<typeof checkOutReservation>[1]) =>
  db.$transaction((tx) => checkOutReservation(tx, input));
const record = (input: Parameters<typeof recordReturn>[1]) =>
  db.$transaction((tx) => recordReturn(tx, input));

// What the handout screen sends with a checkout.
const versionOf = async (reservationId: string) =>
  (
    await db.reservation.findUniqueOrThrow({
      where: { id: reservationId },
    })
  ).updatedAt.toISOString();

function createUser(name: string, role: "COACH" | "ADMIN" = "COACH") {
  return db.user.create({
    data: {
      name,
      email: `${role.toLowerCase()}-${randomUUID()}@example.com`,
      role,
    },
  });
}

// A checked-out reservation holding the stock its lines hold.
async function checkedOut(
  coachId: string,
  adminId: string,
  teamName: string,
  lines: { variantId: string; quantity: number }[],
) {
  const reservation = await createReservation(db, coachId, { teamName, lines });
  await checkOut({
    reservationId: reservation.id,
    adminId,
    version: await versionOf(reservation.id),
  });
  return reservation;
}

describe("two returns of the same reservation at the same moment", () => {
  test("change the stock once, and only one is recorded", async () => {
    const coach = await createUser("Aline Martin");
    const admin = await createUser("Admin Exemple", "ADMIN");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await checkedOut(
      coach.id,
      admin.id,
      "Poussines — pirates",
      [{ variantId: variant.id, quantity: 2 }],
    );
    const [line] = await db.reservationLine.findMany({
      where: { reservationId: reservation.id },
    });
    if (!line) {
      throw new Error("the reservation needs a line");
    }
    // A double submission sends the same answer twice.
    const answer = [{ lineId: line.id, returnedQty: 1 }];

    const results = await Promise.all([
      record({
        reservationId: reservation.id,
        adminId: admin.id,
        lines: answer,
      }),
      record({
        reservationId: reservation.id,
        adminId: admin.id,
        lines: answer,
      }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "not-checked-out",
      "returned",
    ]);
    expect(
      (
        await db.reservation.findUniqueOrThrow({
          where: { id: reservation.id },
        })
      ).status,
    ).toBe("RETURNED");
    // One piece came back and one is missing: once, not twice.
    expect(
      await db.variant.findUniqueOrThrow({ where: { id: variant.id } }),
    ).toMatchObject({ availableQty: 4, totalQty: 4 });
    expect(
      (await db.reservationLine.findUniqueOrThrow({ where: { id: line.id } }))
        .returnedQty,
    ).toBe(1);
  }, 30_000);
});

describe("a rush of returns on reservations that share variants", () => {
  test("leaves every variant holding exactly the quantity of its open lines", async () => {
    const admin = await createUser("Admin Exemple", "ADMIN");
    const coaches = [];
    for (let index = 0; index < 8; index += 1) {
      coaches.push(await createUser(`Coach ${index}`));
    }
    // Four variants every reservation reaches, so concurrent returns meet on
    // the same rows. Stock rule 4 keeps them ordered by variant id.
    const variants = [];
    for (let index = 0; index < 4; index += 1) {
      variants.push(
        await createVariant(db, {
          sizeValue: String(index + 2),
          totalQty: 20,
        }),
      );
    }
    const booked = [];
    for (const [index, coach] of coaches.entries()) {
      const first = variants[index % variants.length];
      const second = variants[(index + 2) % variants.length];
      if (!first || !second) {
        throw new Error("the test needs its variants");
      }
      booked.push(
        await checkedOut(coach.id, admin.id, `Équipe ${index}`, [
          { variantId: first.id, quantity: 1 },
          { variantId: second.id, quantity: 2 },
        ]),
      );
    }

    // Six returns land at the same moment; two reservations stay out, so the
    // variants keep holding something. Some pieces come back whole, some are
    // missing: the missing ones must leave the stock exactly once.
    const answers = await Promise.all(
      booked.slice(0, 6).map(async (reservation) => {
        const lines = await db.reservationLine.findMany({
          where: { reservationId: reservation.id, removedAt: null },
        });
        return {
          reservationId: reservation.id,
          adminId: admin.id,
          lines: lines.map(({ id, quantity }) => ({
            lineId: id,
            // Half the pieces of every second line are missing.
            returnedQty: quantity === 2 ? 1 : quantity,
          })),
        };
      }),
    );
    const results = await Promise.all(answers.map((answer) => record(answer)));

    for (const result of results) {
      expect(result).toEqual({ status: "returned" });
    }

    // What every variant holds is what the reservations that did not close
    // still say: total minus available is the quantity on the open lines of
    // the reservations that are still out.
    const held = await db.reservationLine.groupBy({
      by: ["variantId"],
      where: {
        removedAt: null,
        reservation: { status: { in: ["RESERVED", "CHECKED_OUT"] } },
      },
      _sum: { quantity: true },
    });
    const heldByVariant = new Map(
      held.map(({ variantId, _sum }) => [variantId, _sum.quantity ?? 0]),
    );
    expect([...heldByVariant.values()].reduce((a, b) => a + b, 0)).toBe(6);
    for (const variant of variants) {
      if (!variant) {
        throw new Error("the test needs its variants");
      }
      const { totalQty, availableQty } = await db.variant.findUniqueOrThrow({
        where: { id: variant.id },
      });
      expect(totalQty - availableQty).toBe(heldByVariant.get(variant.id) ?? 0);
    }
    // Every line that was not removed got its returned quantity exactly once,
    // and only on the reservations that closed.
    const answered = await db.reservationLine.findMany({
      where: {
        reservationId: { in: booked.slice(0, 6).map(({ id }) => id) },
        removedAt: null,
      },
    });
    expect(answered).toHaveLength(12);
    for (const line of answered) {
      expect(line.returnedQty).not.toBeNull();
    }
    const stillOut = await db.reservationLine.findMany({
      where: {
        reservationId: { in: booked.slice(6).map(({ id }) => id) },
        removedAt: null,
      },
    });
    for (const line of stillOut) {
      expect(line.returnedQty).toBeNull();
    }
  }, 60_000);
});
