import { describe, expect, test } from "vitest";
import {
  cancelMyReservationSchema,
  changeMyReservationLineSchema,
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

describe("changeMyReservationLineSchema", () => {
  test("accepts a reservation id, a line id and a quantity", () => {
    const input = {
      reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
      lineId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f",
      quantity: 3,
    };
    expect(changeMyReservationLineSchema.parse(input)).toEqual(input);
  });

  test.each([
    ["not an object", "text"],
    [
      "a bad line id",
      {
        reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
        lineId: "no",
        quantity: 3,
      },
    ],
    [
      "a missing quantity",
      {
        reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
        lineId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f",
      },
    ],
    // The minimum is 1: removing the line is the action for 0.
    [
      "a quantity of 0",
      {
        reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
        lineId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f",
        quantity: 0,
      },
    ],
    [
      "a negative quantity",
      {
        reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
        lineId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f",
        quantity: -1,
      },
    ],
    // The same bound as a basket line: a larger number fails the int4 write.
    [
      "a quantity no column can hold",
      {
        reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
        lineId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f",
        quantity: 2_147_483_648,
      },
    ],
  ])("refuses %s", (_name, input) => {
    expect(changeMyReservationLineSchema.safeParse(input).success).toBe(false);
  });

  test("refuses a quantity that is not an integer, with a message for the field", () => {
    const result = changeMyReservationLineSchema.safeParse({
      reservationId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e",
      lineId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f",
      quantity: 1.5,
    });
    expect(result.success).toBe(false);
    expect(result.success ? null : result.error.issues[0]?.message).toBe(
      "La quantité doit être un nombre entier.",
    );
  });
});
