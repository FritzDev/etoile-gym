// The my-reservations actions, called directly as anyone on the internet
// could. Only the headers of the request being served are faked: sessions and
// cookies are real. The engine under the actions is tested in
// src/lib/reservations/; this file is about the endpoints.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/reservations/actions";
import { db } from "@/lib/core/db";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../../tests/support/auth-requests";
import {
  createCoach,
  createReservation,
  createVariant,
} from "../../../../tests/support/costume-records";
import { emptyDatabase } from "../../../../tests/support/empty-database";

const incoming = vi.hoisted(() => ({ cookie: "" }));
const perRequest = new AsyncLocalStorage<string>();
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: perRequest.getStore() ?? incoming.cookie }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

beforeEach(async () => {
  incoming.cookie = "";
  vi.mocked(refresh).mockClear();
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

let address = 0;
function nextAddress() {
  address += 1;
  return `198.21.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signInAs(email: string, password: string) {
  const response = await sendSignIn(email, password, { ip: nextAddress() });
  return { status: response.status, cookie: cookieOf(response) };
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const { cookie } = await signInAs(user.email, user.password);
  incoming.cookie = cookie;
  return user;
}

// A reservation of the signed-in coach, holding stock as a confirmation
// leaves it.
async function ownReservation(coachId: string) {
  const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
  const reservation = await createReservation(db, coachId, {
    teamName: "Poussines — pirates",
    lines: [{ variantId: variant.id, quantity: 2 }],
  });
  return { variant, reservation };
}

const lineIdOf = async (reservationId: string) =>
  (
    await db.reservationLine.findFirstOrThrow({
      where: { reservationId },
    })
  ).id;

const stateOf = async (variantId: string, reservationId: string) => ({
  status: (
    await db.reservation.findUniqueOrThrow({ where: { id: reservationId } })
  ).status,
  availableQty: (
    await db.variant.findUniqueOrThrow({ where: { id: variantId } })
  ).availableQty,
});

describe("who may act on a reservation", () => {
  test("the module exports the my-reservations actions", () => {
    expect(Object.keys(actions).sort()).toEqual([
      "cancelMyReservation",
      "changeMyReservationLine",
      "removeMyReservationLine",
    ]);
  });

  test("a visitor is refused, and nothing changes", async () => {
    const { variant, reservation } = await ownReservation(
      (await createCoach(db)).id,
    );
    const before = await stateOf(variant.id, reservation.id);

    expect(
      await actions.cancelMyReservation({ reservationId: reservation.id }),
    ).toEqual({ status: "signed-out" });
    expect(
      await actions.removeMyReservationLine({
        reservationId: reservation.id,
        lineId: await lineIdOf(reservation.id),
      }),
    ).toEqual({ status: "signed-out" });
    expect(
      await actions.changeMyReservationLine({
        reservationId: reservation.id,
        lineId: await lineIdOf(reservation.id),
        quantity: 1,
      }),
    ).toEqual({ status: "signed-out" });
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a deactivated coach is refused, and nothing changes", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { variant, reservation } = await ownReservation(coachId);
    await db.user.update({
      where: { id: coachId },
      data: { deactivatedAt: new Date() },
    });
    const before = await stateOf(variant.id, reservation.id);

    expect(
      await actions.cancelMyReservation({ reservationId: reservation.id }),
    ).toEqual({ status: "signed-out" });
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a coach cancels their own reservation, even once booking is closed", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { variant, reservation } = await ownReservation(coachId);
    // Booking has been over for an hour: cancelling is still allowed
    // (docs/DECISIONS.md, 010).
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 7_200_000),
        closesAt: new Date(Date.now() - 3_600_000),
      },
    });

    const result = await actions.cancelMyReservation({
      reservationId: reservation.id,
    });

    expect(result).toEqual({ status: "cancelled" });
    expect(await stateOf(variant.id, reservation.id)).toEqual({
      status: "CANCELLED",
      availableQty: 5,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("a coach removes one of their own lines", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { variant, reservation } = await ownReservation(coachId);

    const result = await actions.removeMyReservationLine({
      reservationId: reservation.id,
      lineId: await lineIdOf(reservation.id),
    });

    expect(result).toEqual({ status: "removed", cancelled: true });
    expect(await stateOf(variant.id, reservation.id)).toEqual({
      status: "CANCELLED",
      availableQty: 5,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("an admin cancels their own reservation too", async () => {
    const { id: adminId } = await signedIn("ADMIN");
    const { variant, reservation } = await ownReservation(adminId);

    const result = await actions.cancelMyReservation({
      reservationId: reservation.id,
    });

    expect(result).toEqual({ status: "cancelled" });
    expect(await stateOf(variant.id, reservation.id)).toEqual({
      status: "CANCELLED",
      availableQty: 5,
    });
  });

  test("another coach's reservation is never reachable, not even by calling the action directly", async () => {
    const { id: coachId } = await signedIn("COACH");
    const other = await createCoach(db);
    const { variant, reservation } = await ownReservation(other.id);
    const before = await stateOf(variant.id, reservation.id);

    const cancel = await actions.cancelMyReservation({
      reservationId: reservation.id,
    });
    const remove = await actions.removeMyReservationLine({
      reservationId: reservation.id,
      lineId: await lineIdOf(reservation.id),
    });
    const change = await actions.changeMyReservationLine({
      reservationId: reservation.id,
      lineId: await lineIdOf(reservation.id),
      quantity: 1,
    });

    expect(cancel).toEqual({ status: "not-found" });
    expect(remove).toEqual({ status: "not-found" });
    expect(change).toEqual({ status: "not-found" });
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
    // The signed-in coach's own id was never in the input: nothing to check.
    expect(coachId).not.toBe(other.id);
  });
});

describe("changing a line's quantity", () => {
  test("a coach lowers their own line, even once booking is closed", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { variant, reservation } = await ownReservation(coachId);
    // Booking has been over for an hour: lowering is still allowed
    // (docs/DECISIONS.md, 010 and 062).
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 7_200_000),
        closesAt: new Date(Date.now() - 3_600_000),
      },
    });

    const result = await actions.changeMyReservationLine({
      reservationId: reservation.id,
      lineId: await lineIdOf(reservation.id),
      quantity: 1,
    });

    expect(result).toEqual({ status: "changed" });
    expect(await stateOf(variant.id, reservation.id)).toEqual({
      status: "RESERVED",
      availableQty: 4,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("a coach raises their own line while booking is open", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { variant, reservation } = await ownReservation(coachId);
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 60_000),
        closesAt: new Date(Date.now() + 3_600_000),
      },
    });

    const result = await actions.changeMyReservationLine({
      reservationId: reservation.id,
      lineId: await lineIdOf(reservation.id),
      quantity: 3,
    });

    expect(result).toEqual({ status: "changed" });
    expect(await stateOf(variant.id, reservation.id)).toEqual({
      status: "RESERVED",
      availableQty: 2,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("a raise is refused once booking is closed, and nothing changes", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { variant, reservation } = await ownReservation(coachId);
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 7_200_000),
        closesAt: new Date(Date.now() - 3_600_000),
      },
    });

    const result = await actions.changeMyReservationLine({
      reservationId: reservation.id,
      lineId: await lineIdOf(reservation.id),
      quantity: 3,
    });

    expect(result).toEqual({ status: "window-closed" });
    expect(await stateOf(variant.id, reservation.id)).toEqual({
      status: "RESERVED",
      availableQty: 3,
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("an unchanged quantity is answered without a refresh", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { variant, reservation } = await ownReservation(coachId);

    const result = await actions.changeMyReservationLine({
      reservationId: reservation.id,
      lineId: await lineIdOf(reservation.id),
      quantity: 2,
    });

    expect(result).toEqual({ status: "unchanged" });
    expect(await stateOf(variant.id, reservation.id)).toEqual({
      status: "RESERVED",
      availableQty: 3,
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a raise beyond the stock is refused, and nothing changes", async () => {
    const { id: coachId } = await signedIn("COACH");
    const other = await createCoach(db);
    const { variant, reservation } = await ownReservation(other.id);
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(Date.now() - 60_000),
        closesAt: new Date(Date.now() + 3_600_000),
      },
    });
    // The signed-in coach holds two of the three pieces left; asking for
    // two more is short.
    const own = await createReservation(db, coachId, {
      teamName: "Poussines — concurrentes",
      lines: [{ variantId: variant.id, quantity: 2 }],
    });
    const before = await stateOf(variant.id, reservation.id);

    const result = await actions.changeMyReservationLine({
      reservationId: own.id,
      lineId: await lineIdOf(own.id),
      quantity: 4,
    });

    expect(result).toEqual({ status: "short" });
    // Neither reservation changed: the stock is still held the same way.
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(
      (
        await db.reservationLine.findFirstOrThrow({
          where: { reservationId: own.id },
        })
      ).quantity,
    ).toBe(2);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("invalid input", () => {
  test("is refused without a word about it", async () => {
    await signedIn("COACH");
    const other = await createCoach(db);
    const { variant, reservation } = await ownReservation(other.id);
    const before = await stateOf(variant.id, reservation.id);

    expect(await actions.cancelMyReservation("text")).toEqual({
      status: "invalid",
    });
    expect(await actions.cancelMyReservation({ reservationId: "no" })).toEqual({
      status: "invalid",
    });
    expect(
      await actions.removeMyReservationLine({ reservationId: randomUUID() }),
    ).toEqual({ status: "invalid" });
    expect(
      await actions.removeMyReservationLine({
        reservationId: reservation.id,
        lineId: await lineIdOf(reservation.id),
        extra: "ignored",
      }),
    ).toMatchObject({ status: "not-found" });
    // A quantity below 1, not a whole number, or not a number at all.
    const lineInput = {
      reservationId: reservation.id,
      lineId: await lineIdOf(reservation.id),
    };
    expect(await actions.changeMyReservationLine(lineInput)).toEqual({
      status: "invalid",
    });
    expect(
      await actions.changeMyReservationLine({ ...lineInput, quantity: 0 }),
    ).toEqual({
      status: "invalid",
    });
    expect(
      await actions.changeMyReservationLine({ ...lineInput, quantity: 1.5 }),
    ).toEqual({ status: "invalid" });
    expect(
      await actions.changeMyReservationLine({ ...lineInput, quantity: "2" }),
    ).toEqual({ status: "invalid" });
    expect(
      await actions.changeMyReservationLine({
        ...lineInput,
        quantity: 2,
        extra: "ignored",
      }),
    ).toMatchObject({ status: "not-found" });

    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("failures", () => {
  test("a database failure is answered without saying what it was", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { reservation } = await ownReservation(coachId);
    vi.spyOn(db, "$transaction").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(
      await actions.cancelMyReservation({ reservationId: reservation.id }),
    ).toEqual({ status: "failed" });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a database failure during a change is answered the same way", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { reservation } = await ownReservation(coachId);
    vi.spyOn(db, "$transaction").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(
      await actions.changeMyReservationLine({
        reservationId: reservation.id,
        lineId: await lineIdOf(reservation.id),
        quantity: 1,
      }),
    ).toEqual({ status: "failed" });
    expect(refresh).not.toHaveBeenCalled();
  });
});
