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

    expect(cancelAdminReservationSchema.parse({ reservationId })).toEqual({
      reservationId,
    });
  });

  test("accept a checkout that also names the version the screen showed", () => {
    const reservationId = randomUUID();
    const version = "2026-12-01T10:00:00.123Z";

    expect(checkOutReservationSchema.parse({ reservationId, version })).toEqual(
      { reservationId, version },
    );
    // A checkout without a version is a broken request: the screen always
    // has one to send.
    expect(checkOutReservationSchema.safeParse({ reservationId }).success).toBe(
      false,
    );
  });

  test("refuse a broken request, not a field to correct", () => {
    const version = "2026-12-01T10:00:00.123Z";
    expect(
      checkOutReservationSchema.safeParse({
        reservationId: "no",
        version,
      }).success,
    ).toBe(false);
    expect(
      checkOutReservationSchema.safeParse({
        reservationId: randomUUID(),
        version: "today",
      }).success,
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
