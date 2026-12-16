import { describe, expect, test } from "vitest";
import { bookingWindowTimeline } from "@/lib/booking/timeline";

const opensAt = new Date("2026-06-01T09:00:00.000Z");
const closesAt = new Date("2026-06-11T09:00:00.000Z");
const window = { opensAt, closesAt, closedAt: null };
const day = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(opensAt.getTime() + days * day);

describe("bookingWindowTimeline", () => {
  test("stays at the opening before the period starts", () => {
    expect(bookingWindowTimeline(window, at(-2))).toEqual({
      progress: 0,
      marker: 0,
    });
  });

  test("draws today's share of the period while it is open", () => {
    expect(bookingWindowTimeline(window, at(5))).toEqual({
      progress: 50,
      marker: 50,
    });
  });

  test("reaches the closing once the dates have passed", () => {
    expect(bookingWindowTimeline(window, at(12))).toEqual({
      progress: 100,
      marker: 100,
    });
  });

  // A manual close stops the fill where booking stopped, while today's marker
  // stays where today is.
  test("stops the fill at a close by hand, and keeps today's marker", () => {
    expect(
      bookingWindowTimeline({ ...window, closedAt: at(3) }, at(7)),
    ).toEqual({ progress: 30, marker: 70 });
  });

  test("shows no fill when a future period is closed by hand", () => {
    expect(
      bookingWindowTimeline({ ...window, closedAt: at(-1) }, at(-1)),
    ).toEqual({ progress: 0, marker: 0 });
  });

  // The database check refuses it; the screen must not divide by zero if a row
  // is ever wrong.
  test("draws an empty bar for an impossible period", () => {
    expect(
      bookingWindowTimeline(
        { opensAt, closesAt: opensAt, closedAt: null },
        at(1),
      ),
    ).toEqual({ progress: 0, marker: 0 });
  });
});
