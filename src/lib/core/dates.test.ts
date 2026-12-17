import { describe, expect, test, vi } from "vitest";
import {
  currentParisYear,
  formatDate,
  formatDateTime,
  formatParisDateTimeInput,
  parseParisDateTime,
  resolveParisDateTimeInput,
} from "@/lib/core/dates";

describe("formatDate", () => {
  test("shows the day in Paris time, without the clock", () => {
    expect(formatDate(new Date("2026-01-10T23:30:00.000Z"))).toBe(
      "11 janvier 2026",
    );
  });
});

describe("currentParisYear", () => {
  test.each([
    // 31 December in Paris, still before midnight.
    ["2026-12-31T22:59:59Z", 2026],
    // Midnight in Paris is 23:00 UTC in winter.
    ["2026-12-31T23:00:00Z", 2027],
    ["2027-01-01T00:00:00Z", 2027],
    ["2026-01-01T00:00:00Z", 2026],
  ])("reads %s as %i in Paris", (utc, expected) => {
    expect(currentParisYear(new Date(utc))).toBe(expected);
  });

  test("reads the current instant when no date is given", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-31T23:30:00.000Z"));
      expect(currentParisYear()).toBe(2027);
    } finally {
      vi.useRealTimers();
    }
  });
});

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

describe("parseParisDateTime", () => {
  test.each([
    // Winter is one hour ahead of UTC, summer two.
    ["2026-01-10T08:00", "2026-01-10T07:00:00.000Z"],
    ["2026-07-10T08:00", "2026-07-10T06:00:00.000Z"],
    // The last Sunday of March: 02:00 becomes 03:00.
    ["2026-03-29T01:59", "2026-03-29T00:59:00.000Z"],
    ["2026-03-29T03:00", "2026-03-29T01:00:00.000Z"],
    ["2026-03-29T03:01", "2026-03-29T01:01:00.000Z"],
    // The last Sunday of October: 03:00 becomes 02:00.
    ["2026-10-25T01:59", "2026-10-24T23:59:00.000Z"],
    ["2026-10-25T03:00", "2026-10-25T02:00:00.000Z"],
    ["2026-10-25T02:30", "2026-10-25T00:30:00.000Z"],
  ])("reads %s as Paris time", (local, expected) => {
    expect(parseParisDateTime(local)?.toISOString()).toBe(expected);
  });

  test("refuses the hour the March change skips", () => {
    expect(parseParisDateTime("2026-03-29T02:00")).toBeNull();
    expect(parseParisDateTime("2026-03-29T02:59")).toBeNull();
  });

  test("takes the first of the two October occurrences", () => {
    // 02:30 exists at 00:30Z (summer) and at 01:30Z (winter).
    expect(parseParisDateTime("2026-10-25T02:30")?.toISOString()).toBe(
      "2026-10-25T00:30:00.000Z",
    );
  });

  test.each([
    ["nothing", ""],
    ["a date without a time", "2026-01-10"],
    ["a time without seconds", "2026-01-10T08:00:00"],
    ["a name", "demain"],
    ["an impossible day", "2026-02-30T10:00"],
    ["an impossible month", "2026-13-01T10:00"],
    ["an impossible hour", "2026-01-10T24:00"],
    ["an impossible minute", "2026-01-10T08:60"],
    ["a missing leading zero", "2026-1-10T08:00"],
  ])("refuses %s", (_name, value) => {
    expect(parseParisDateTime(value)).toBeNull();
  });
});

describe("formatParisDateTimeInput", () => {
  test.each([
    ["2026-01-10T07:00:00Z", "2026-01-10T08:00"],
    ["2026-07-10T06:00:00Z", "2026-07-10T08:00"],
    // Midnight is 00:00, not 24:00.
    ["2026-01-09T23:00:00Z", "2026-01-10T00:00"],
    // Both sides of the March change.
    ["2026-03-29T00:59:00Z", "2026-03-29T01:59"],
    ["2026-03-29T01:00:00Z", "2026-03-29T03:00"],
    // Both sides of the October change.
    ["2026-10-25T00:59:00Z", "2026-10-25T02:59"],
    ["2026-10-25T01:00:00Z", "2026-10-25T02:00"],
  ])("writes %s as %s", (utc, expected) => {
    expect(formatParisDateTimeInput(new Date(utc))).toBe(expected);
  });

  test("round-trips every readable value", () => {
    for (const local of [
      "2026-01-10T08:00",
      "2026-03-29T01:59",
      "2026-03-29T03:00",
      "2026-10-25T01:59",
      "2026-10-25T03:00",
    ]) {
      const parsed = parseParisDateTime(local);
      expect(parsed).not.toBeNull();
      expect(formatParisDateTimeInput(parsed as Date)).toBe(local);
    }
  });
});

describe("resolveParisDateTimeInput", () => {
  test("reads a changed value as the typed Paris time", () => {
    const stored = new Date("2026-01-10T07:00:00.000Z");

    expect(
      resolveParisDateTimeInput("2026-01-10T09:00", stored)?.toISOString(),
    ).toBe("2026-01-10T08:00:00.000Z");
    expect(
      resolveParisDateTimeInput("2026-01-10T07:00", null)?.toISOString(),
    ).toBe("2026-01-10T06:00:00.000Z");
  });

  test("keeps the stored instant of the repeated October hour", () => {
    // The field shows 02:30 for both occurrences; this one is the second.
    const second = new Date("2026-10-25T01:30:00.000Z");
    const shown = formatParisDateTimeInput(second);

    expect(shown).toBe("2026-10-25T02:30");
    // On its own, the typed value reads as the earlier occurrence.
    expect(parseParisDateTime(shown)?.toISOString()).toBe(
      "2026-10-25T00:30:00.000Z",
    );
    expect(resolveParisDateTimeInput(shown, second)?.toISOString()).toBe(
      second.toISOString(),
    );
  });

  test("keeps the seconds the field cannot show", () => {
    const stored = new Date("2026-01-10T07:00:45.250Z");

    expect(formatParisDateTimeInput(stored)).toBe("2026-01-10T08:00");
    expect(
      resolveParisDateTimeInput("2026-01-10T08:00", stored)?.toISOString(),
    ).toBe("2026-01-10T07:00:45.250Z");
  });

  test("refuses a value the field cannot read when nothing is stored", () => {
    expect(resolveParisDateTimeInput("", null)).toBeNull();
  });
});
