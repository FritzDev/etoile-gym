import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  cancelAdminReservationSchema,
  checkOutReservationSchema,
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
