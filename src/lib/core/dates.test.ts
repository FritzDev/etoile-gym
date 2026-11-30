import { describe, expect, test } from "vitest";
import { formatDateTime } from "@/lib/core/dates";

describe("formatDateTime", () => {
  // France moves its clocks on the last Sunday of March and of October.
  test.each([
    ["2026-03-29T00:59:00Z", "29 mars 2026 à 01:59"],
    ["2026-03-29T01:00:00Z", "29 mars 2026 à 03:00"],
    ["2026-10-25T00:59:00Z", "25 octobre 2026 à 02:59"],
    ["2026-10-25T01:00:00Z", "25 octobre 2026 à 02:00"],
    ["2026-12-31T23:30:00Z", "1 janvier 2027 à 00:30"],
  ])("shows %s in Paris time", (utc, expected) => {
    // The first day of a month is written « 1er » by some versions.
    expect(formatDateTime(new Date(utc)).replace("1er ", "1 ")).toBe(expected);
  });
});
