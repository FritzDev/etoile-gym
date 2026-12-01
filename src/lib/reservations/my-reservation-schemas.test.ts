import { describe, expect, test } from "vitest";
import {
  cancelMyReservationSchema,
  removeMyReservationLineSchema,
} from "@/lib/reservations/my-reservation-schemas";

describe("cancelMyReservationSchema", () => {
  test("accepts a reservation id", () => {
    expect(
      cancelMyReservationSchema.parse({
        reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
      }),
    ).toEqual({ reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e" });
  });

  test.each([
    ["not an object", "text"],
    ["not a uuid", { reservationId: "no" }],
    ["missing", {}],
  ])("refuses %s", (_name, input) => {
    expect(cancelMyReservationSchema.safeParse(input).success).toBe(false);
  });
});

describe("removeMyReservationLineSchema", () => {
  test("accepts a reservation id and a line id", () => {
    const input = {
      reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
      lineId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f",
    };
    expect(removeMyReservationLineSchema.parse(input)).toEqual(input);
  });

  test.each([
    ["not an object", "text"],
    [
      "a bad line id",
      {
        reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
        lineId: "no",
      },
    ],
    [
      "a missing line id",
      { reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e" },
    ],
  ])("refuses %s", (_name, input) => {
    expect(removeMyReservationLineSchema.safeParse(input).success).toBe(false);
  });
});
