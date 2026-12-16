// The races the rules are for: a double checkout, a checkout against a
// cancellation, a double cancellation, and a rush of both. Stock is never
// restored twice, and what each variant holds always matches its open lines
// ("Stock rules" in docs/TECHNICAL_PLAN.md, rules 4 and 6; docs/DECISIONS.md,
// 028). On a real PostgreSQL.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import {
  cancelReservation,
  checkOutReservation,
} from "@/lib/reservations/admin-reservations";
import {
  createReservation,
  createVariant,
} from "../../../tests/support/costume-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

// What the Server Actions do: each change is one transaction.
const cancel = (input: Parameters<typeof cancelReservation>[1]) =>
  db.$transaction((tx) => cancelReservation(tx, input));
const checkOut = (input: Parameters<typeof checkOutReservation>[1]) =>
  db.$transaction((tx) => checkOutReservation(tx, input));

function createAdmin(name: string) {
  return db.user.create({
    data: {
      name,
      email: `admin-${randomUUID()}@example.com`,
      role: "ADMIN",
    },
  });
}

function createCoach(name: string) {
  return db.user.create({
    data: { name, email: `coach-${randomUUID()}@example.com` },
  });
}

const availableOf = async (id: string) =>
  (await db.variant.findUniqueOrThrow({ where: { id } })).availableQty;

const statusOf = async (id: string) =>
  (await db.reservation.findUniqueOrThrow({ where: { id } })).status;

// What the handout screen sends with a checkout.
const versionOf = async (id: string) =>
  (
    await db.reservation.findUniqueOrThrow({ where: { id } })
  ).updatedAt.toISOString();

describe("two operations on the same reservation at the same moment", () => {
  test("a double checkout lands once, with one admin", async () => {
    const coach = await createCoach("Aline Martin");
    const first = await createAdmin("Premier Admin");
    const second = await createAdmin("Second Admin");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 2 }],
    });

    // Each version is read before the pair starts, so both checkouts begin
    // in the same tick instead of the second one waiting on a read while
    // the first already runs.
    const version = await versionOf(reservation.id);
    const results = await Promise.all([
      checkOut({
        reservationId: reservation.id,
        adminId: first.id,
        version,
      }),
      checkOut({
        reservationId: reservation.id,
        adminId: second.id,
        version,
      }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "checked-out",
      "not-reserved",
    ]);
    const row = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(row.status).toBe("CHECKED_OUT");
    expect([first.id, second.id]).toContain(row.checkedOutById);
    expect(await availableOf(variant.id)).toBe(3);
  });

  test("a double cancel restores the stock once", async () => {
    const coach = await createCoach("Aline Martin");
    const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
    const reservation = await createReservation(db, coach.id, {
      lines: [{ variantId: variant.id, quantity: 3 }],
    });

    const results = await Promise.all([
      cancel({ reservationId: reservation.id }),
      cancel({ reservationId: reservation.id }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "cancelled",
      "not-reserved",
    ]);
    expect(await availableOf(variant.id)).toBe(5);
    expect(await statusOf(reservation.id)).toBe("CANCELLED");
  });

  test("a checkout racing a cancellation leaves exactly one of them done", async () => {
    const admin = await createAdmin("Admin Exemple");
    for (let round = 0; round < 8; round += 1) {
      const coach = await createCoach("Aline Martin");
      const variant = await createVariant(db, { sizeValue: "S", totalQty: 5 });
      const reservation = await createReservation(db, coach.id, {
        lines: [{ variantId: variant.id, quantity: 2 }],
      });

      // The version is read first, so the checkout and the cancellation
      // start in the same tick and the race decides, not a read's round
      // trip.
      const version = await versionOf(reservation.id);
      const [checkout, cancellation] = await Promise.all([
        checkOut({
          reservationId: reservation.id,
          adminId: admin.id,
          version,
        }),
        cancel({ reservationId: reservation.id }),
      ]);

      if (cancellation.status === "cancelled") {
        expect(checkout).toEqual({ status: "not-reserved" });
        expect(await statusOf(reservation.id)).toBe("CANCELLED");
        expect(await availableOf(variant.id)).toBe(5);
      } else {
        expect(cancellation).toEqual({ status: "not-reserved" });
        expect(checkout).toEqual({ status: "checked-out" });
        expect(await statusOf(reservation.id)).toBe("CHECKED_OUT");
        expect(await availableOf(variant.id)).toBe(3);
      }
    }
  });
});

describe("a rush of checkouts and cancellations", () => {
  test("each variant holds exactly the quantity of its open lines", async () => {
    const admin = await createAdmin("Admin Exemple");
    const coaches = [];
    for (let index = 0; index < 8; index += 1) {
      coaches.push(await createCoach(`Coach ${index}`));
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
      booked.push(reservation);
    }

    // Half the reservations are handed out, the others are cancelled, all
    // at the same moment: the versions are read first, so no checkout
    // starts behind its own read while the cancellations already run.
    const versions = await Promise.all(booked.map(({ id }) => versionOf(id)));
    const answers = await Promise.all([
      ...booked.slice(0, 4).map(({ id }, index) =>
        checkOut({
          reservationId: id,
          adminId: admin.id,
          version: versions[index] ?? "",
        }),
      ),
      ...booked.slice(4).map(({ id }) => cancel({ reservationId: id })),
    ]);

    // Every answer is one the screens can show.
    for (const answer of answers) {
      expect(["checked-out", "cancelled"]).toContain(answer.status);
    }

    // What every variant holds is what its open lines still held say: the
    // cancelled reservations gave theirs back, the checked-out ones keep it
    // until a return.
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
    for (const variant of variants) {
      expect(await availableOf(variant.id)).toBe(
        variant.totalQty - (heldByVariant.get(variant.id) ?? 0),
      );
    }
  }, 60_000);
});
