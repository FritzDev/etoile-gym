import { describe, expect, test } from "vitest";
import {
  bookingWindowFieldErrors,
  bookingWindowSchema,
} from "@/lib/booking/booking-window-schemas";

const valid = { opensAt: "2026-01-10T08:00", closesAt: "2026-01-20T18:00" };

const errorsOf = (input: unknown) => {
  const parsed = bookingWindowSchema.safeParse(input);
  if (parsed.success) {
    throw new Error("the form should have refused this input");
  }
  return bookingWindowFieldErrors(parsed.error);
};

describe("bookingWindowSchema", () => {
  test("accepts an opening before the closing", () => {
    expect(bookingWindowSchema.safeParse(valid).success).toBe(true);
  });

  test("accepts the two October occurrences of a time", () => {
    expect(
      bookingWindowSchema.safeParse({
        opensAt: "2026-10-25T02:30",
        closesAt: "2026-10-26T10:00",
      }).success,
    ).toBe(true);
  });

  test.each([
    ["a missing opening", { opensAt: "", closesAt: valid.closesAt }, "opensAt"],
    [
      "a missing closing",
      { opensAt: valid.opensAt, closesAt: " " },
      "closesAt",
    ],
    [
      "a day that does not exist",
      { opensAt: "2026-02-30T10:00", closesAt: valid.closesAt },
      "opensAt",
    ],
    [
      "the hour the March change skips",
      { opensAt: "2026-03-29T02:30", closesAt: valid.closesAt },
      "opensAt",
    ],
  ])("refuses %s", (_name, input, field) => {
    expect(errorsOf(input)).toMatchObject({ [field]: expect.any(String) });
  });

  test.each([
    ["the same time", "2026-01-10T08:00"],
    ["an earlier closing", "2026-01-10T07:59"],
  ])("refuses %s", (_name, closesAt) => {
    expect(errorsOf({ opensAt: valid.opensAt, closesAt })).toEqual({
      closesAt: "La fermeture doit être après l’ouverture.",
    });
  });

  test("compares the Paris instants, not the typed strings", () => {
    // Same wall clock, but the October change makes 02:30 come twice.
    expect(
      bookingWindowSchema.safeParse({
        opensAt: "2026-10-25T02:30",
        closesAt: "2026-10-25T03:00",
      }).success,
    ).toBe(true);
  });

  test.each([
    ["nothing", {}],
    ["a number", { opensAt: 1, closesAt: 2 }],
    ["extra text", { opensAt: "demain", closesAt: "après-demain" }],
  ])("refuses %s", (_name, input) => {
    expect(Object.keys(errorsOf(input)).length).toBeGreaterThan(0);
  });
});
