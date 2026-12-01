import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  cancelAdminReservationSchema,
  checkOutReservationSchema,
  recordReturnSchema,
  reservationStatusSchema,
} from "@/lib/reservations/admin-reservation-schemas";

describe("the admin reservation inputs", () => {
  test("accept a reservation id", () => {
    const reservationId = randomUUID();

    expect(checkOutReservationSchema.parse({ reservationId })).toEqual({
      reservationId,
    });
    expect(cancelAdminReservationSchema.parse({ reservationId })).toEqual({
      reservationId,
    });
  });

  test("refuse a broken request, not a field to correct", () => {
    expect(
      checkOutReservationSchema.safeParse({ reservationId: "no" }).success,
    ).toBe(false);
    expect(
      cancelAdminReservationSchema.safeParse({ reservationId: 42 }).success,
    ).toBe(false);
  });
});

describe("the return input", () => {
  test("accepts one answer per line", () => {
    const reservationId = randomUUID();
    const lines = [
      { lineId: randomUUID(), returnedQty: 2 },
      { lineId: randomUUID(), returnedQty: 0 },
    ];

    expect(recordReturnSchema.parse({ reservationId, lines })).toEqual({
      reservationId,
      lines,
    });
  });

  test("refuses a line without an identity, or a quantity the handout never gave", () => {
    const reservationId = randomUUID();

    expect(
      recordReturnSchema.safeParse({
        reservationId,
        lines: [{ lineId: "no", returnedQty: 1 }],
      }).success,
    ).toBe(false);
    expect(
      recordReturnSchema.safeParse({
        reservationId,
        lines: [{ lineId: randomUUID(), returnedQty: -1 }],
      }).success,
    ).toBe(false);
    expect(
      recordReturnSchema.safeParse({
        reservationId,
        lines: [{ lineId: randomUUID(), returnedQty: 1.5 }],
      }).success,
    ).toBe(false);
    expect(
      recordReturnSchema.safeParse({
        reservationId,
        lines: [{ lineId: randomUUID() }],
      }).success,
    ).toBe(false);
  });

  test("refuses a return with no answer at all: a checked-out reservation has lines", () => {
    expect(
      recordReturnSchema.safeParse({
        reservationId: randomUUID(),
        lines: [],
      }).success,
    ).toBe(false);
  });
});

describe("reservationStatusSchema", () => {
  test("names the four statuses of the life cycle", () => {
    expect(reservationStatusSchema.options).toEqual([
      "RESERVED",
      "CHECKED_OUT",
      "RETURNED",
      "CANCELLED",
    ]);
  });

  test("refuses a status the database does not know", () => {
    expect(reservationStatusSchema.safeParse("LOST").success).toBe(false);
  });
});
