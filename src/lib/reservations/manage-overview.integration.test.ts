// The Gestion hub's read on a real PostgreSQL: the counters it counts, the
// losses it counts, and the reservations still waiting for an action
// (docs/DECISIONS.md, 041 and 055).
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test } from "vitest";
import { db } from "@/lib/core/db";
import { readManageOverview } from "@/lib/reservations/manage-overview";
import {
  createCostumeModel,
  createReservation,
  createVariant,
} from "../../../tests/support/costume-records";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

function createUser(name: string, role: "COACH" | "ADMIN" = "COACH") {
  return db.user.create({
    data: {
      name,
      email: `${role.toLowerCase()}-${randomUUID()}@example.com`,
      role,
    },
  });
}

// The booking window is decided by the database's clock, so the tests take
// the clock's day, not a date written in the test.
const now = new Date();
const day = 24 * 60 * 60 * 1000;

async function openWindow() {
  await db.bookingWindow.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      opensAt: new Date(now.getTime() - day),
      closesAt: new Date(now.getTime() + day),
    },
    update: {
      opensAt: new Date(now.getTime() - day),
      closesAt: new Date(now.getTime() + day),
      closedAt: null,
    },
  });
}

async function setCreatedAt(reservationId: string, date: Date) {
  await db.reservation.update({
    where: { id: reservationId },
    data: { createdAt: date },
  });
}

describe("readManageOverview", () => {
  test("counts nothing and reads no booking window on an empty database", async () => {
    await expect(readManageOverview(db)).resolves.toEqual({
      counters: { reserved: 0, checkedOut: 0, returned: 0, losses: 0 },
      toHandle: [],
      booking: { state: "not-configured", window: null },
    });
  });

  test("counts each status, the losses, and the reservations to handle in order", async () => {
    await openWindow();
    const admin = await createUser("Dominique Exemple", "ADMIN");
    const coach = await createUser("Aline Martin");
    const firstModel = await createCostumeModel(db, { name: "Tutus rouges" });
    const secondModel = await createCostumeModel(db, { name: "Jupes kaki" });
    const firstVariant = await createVariant(db, {
      costumeModelId: firstModel.id,
      sizeValue: "7",
      totalQty: 50,
    });
    const secondVariant = await createVariant(db, {
      costumeModelId: secondModel.id,
      sizeValue: "10",
      totalQty: 50,
    });

    const checkedOut = await createReservation(db, coach.id, {
      teamName: "Poussines",
      lines: [{ variantId: firstVariant.id, quantity: 2 }],
    });
    await db.reservation.update({
      where: { id: checkedOut.id },
      data: {
        status: "CHECKED_OUT",
        checkedOutAt: now,
        checkedOutById: admin.id,
      },
    });
    await setCreatedAt(checkedOut.id, new Date(now.getTime() - 3 * day));

    const reserved = await createReservation(db, coach.id, {
      teamName: "Benjamins",
      lines: [
        { variantId: firstVariant.id, quantity: 2 },
        { variantId: secondVariant.id, quantity: 3 },
      ],
    });
    await setCreatedAt(reserved.id, new Date(now.getTime() - 2 * day));

    const later = await createReservation(db, coach.id, {
      teamName: "Minimes",
      lines: [{ variantId: firstVariant.id, quantity: 1 }],
    });
    await setCreatedAt(later.id, new Date(now.getTime() - day));

    const returned = await createReservation(db, coach.id, {
      teamName: "Cadettes",
      lines: [{ variantId: firstVariant.id, quantity: 3 }],
    });
    await db.reservation.update({
      where: { id: returned.id },
      data: {
        status: "RETURNED",
        checkedOutAt: now,
        checkedOutById: admin.id,
        returnedAt: now,
        returnedById: admin.id,
      },
    });
    const [returnedLine] = await db.reservationLine.findMany({
      where: { reservationId: returned.id },
    });
    await db.reservationLine.update({
      where: { id: returnedLine?.id },
      data: { returnedQty: 1 },
    });

    const cancelled = await createReservation(db, coach.id, {
      teamName: "Étoiles",
      lines: [{ variantId: secondVariant.id, quantity: 1 }],
    });
    await db.reservation.update({
      where: { id: cancelled.id },
      data: { status: "CANCELLED", cancelledAt: now },
    });

    const overview = await readManageOverview(db, 2);

    expect(overview.counters).toEqual({
      reserved: 2,
      checkedOut: 1,
      returned: 1,
      losses: 1,
    });
    expect(overview.booking.state).toBe("open");
    // The two oldest still waiting: one return, then one handout.
    expect(overview.toHandle.map(({ id }) => id)).toEqual([
      checkedOut.id,
      reserved.id,
    ]);
    expect(overview.toHandle[0]).toMatchObject({
      status: "CHECKED_OUT",
      teamName: "Poussines",
      coachName: "Aline Martin",
      pieces: 2,
      modelCount: 1,
    });
    expect(overview.toHandle[1]).toMatchObject({
      status: "RESERVED",
      teamName: "Benjamins",
      pieces: 5,
      modelCount: 2,
    });

    // The default limit lists every reservation still to handle.
    const all = await readManageOverview(db);
    expect(all.toHandle.map(({ id }) => id)).toEqual([
      checkedOut.id,
      reserved.id,
      later.id,
    ]);
  });

  test("leaves a removed line and a fully returned one out", async () => {
    await openWindow();
    const admin = await createUser("Dominique Exemple", "ADMIN");
    const coach = await createUser("Noa Exemple");
    const variant = await createVariant(db, {
      sizeValue: "S",
      totalQty: 50,
    });

    const reserved = await createReservation(db, coach.id, {
      teamName: "Poussines",
      lines: [{ variantId: variant.id, quantity: 4 }],
    });
    const removed = await createReservation(db, coach.id, {
      teamName: "Minimes",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    await db.reservationLine.updateMany({
      where: { reservationId: removed.id },
      data: { removedAt: now },
    });

    const settled = await createReservation(db, coach.id, {
      teamName: "Benjamins",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    await db.reservation.update({
      where: { id: settled.id },
      data: {
        status: "RETURNED",
        checkedOutAt: now,
        checkedOutById: admin.id,
        returnedAt: now,
        returnedById: admin.id,
      },
    });
    await db.reservationLine.updateMany({
      where: { reservationId: settled.id },
      data: { returnedQty: 2 },
    });

    const overview = await readManageOverview(db);

    expect(overview.counters.losses).toBe(0);
    expect(overview.toHandle.map(({ id }) => id)).toEqual([
      reserved.id,
      removed.id,
    ]);
    expect(overview.toHandle[1]).toMatchObject({ pieces: 0, modelCount: 0 });
  });
});
