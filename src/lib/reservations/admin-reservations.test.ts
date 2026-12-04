// The parts of the admin reservations engine that need no database: reading
// the filters out of the address, and grouping the rows by coach.
import { describe, expect, test } from "vitest";
import type { AdminReservation } from "@/lib/reservations/admin-reservations";
import {
  type AdminReservationFilters,
  groupReservationsByCoach,
  groupReservationsByPage,
  hasActiveAdminFilters,
  parseAdminReservationFilters,
} from "@/lib/reservations/admin-reservations";

describe("parseAdminReservationFilters", () => {
  test("opens on the reservations still to hand out", () => {
    expect(parseAdminReservationFilters({})).toEqual({
      status: "RESERVED",
      search: "",
      teamId: null,
    });
  });

  test("reads every status, and all of them", () => {
    for (const status of [
      "RESERVED",
      "CHECKED_OUT",
      "RETURNED",
      "CANCELLED",
    ] as const) {
      expect(parseAdminReservationFilters({ status }).status).toBe(status);
    }
    expect(parseAdminReservationFilters({ status: "all" }).status).toBeNull();
  });

  test("ignores an unknown status rather than refusing the list", () => {
    expect(parseAdminReservationFilters({ status: "LOST" }).status).toBe(
      "RESERVED",
    );
  });

  test("reads one value of a repeated parameter, and trims the search", () => {
    expect(
      parseAdminReservationFilters({
        q: ["  Poussines  ", "ignored"],
        status: ["CANCELLED", "RESERVED"],
      }),
    ).toEqual({ status: "CANCELLED", search: "Poussines", teamId: null });
  });

  test("keeps a search to what a phone can type", () => {
    const parsed = parseAdminReservationFilters({ q: "x".repeat(150) });

    expect(parsed.search).toHaveLength(100);
  });
});

describe("hasActiveAdminFilters", () => {
  const filters = (
    overrides: Partial<AdminReservationFilters>,
  ): AdminReservationFilters => ({
    status: "RESERVED",
    search: "",
    teamId: null,
    ...overrides,
  });

  test("is quiet on the screen's first state", () => {
    expect(hasActiveAdminFilters(filters({}))).toBe(false);
  });

  test("names a search or another status", () => {
    expect(hasActiveAdminFilters(filters({ search: "tutu" }))).toBe(true);
    expect(hasActiveAdminFilters(filters({ status: null }))).toBe(true);
    expect(hasActiveAdminFilters(filters({ status: "CHECKED_OUT" }))).toBe(
      true,
    );
  });
});

function reservation(
  id: string,
  coachId: string,
  coachName: string,
  teamName: string,
): AdminReservation {
  return {
    id,
    status: "RESERVED",
    teamName,
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
    cancelledAt: null,
    checkedOutAt: null,
    checkedOutByName: null,
    returnedAt: null,
    returnedByName: null,
    coachId,
    coachName,
    coachRole: "COACH",
    coachTeams: [],
    lines: [],
  };
}

describe("groupReservationsByCoach", () => {
  test("puts every reservation of one coach under that coach, in order", () => {
    const groups = groupReservationsByCoach([
      reservation("r1", "a", "Aline Martin", "Poussines"),
      reservation("r2", "a", "Aline Martin", "Benjamins"),
      reservation("r3", "b", "Bruno Petit", "Minimes"),
    ]);

    expect(
      groups.map(({ coachId, coachName, reservations }) => ({
        coachId,
        coachName,
        teams: reservations.map(({ teamName }) => teamName),
      })),
    ).toEqual([
      {
        coachId: "a",
        coachName: "Aline Martin",
        teams: ["Poussines", "Benjamins"],
      },
      { coachId: "b", coachName: "Bruno Petit", teams: ["Minimes"] },
    ]);
  });

  test("has no group for no row", () => {
    expect(groupReservationsByCoach([])).toEqual([]);
  });
});

describe("groupReservationsByPage", () => {
  test("starts a new group for a coach split across a page boundary", () => {
    const groups = groupReservationsByPage(
      [
        reservation("r1", "a", "Aline Martin", "Poussines"),
        reservation("r2", "a", "Aline Martin", "Benjamins"),
        reservation("r3", "a", "Aline Martin", "Minimes"),
        reservation("r4", "b", "Bruno Petit", "Cadets"),
      ],
      2,
    );

    expect(
      groups.map(({ coachId, reservations }) => [coachId, reservations.length]),
    ).toEqual([
      ["a", 2],
      ["a", 1],
      ["b", 1],
    ]);
  });

  test("groups every page of a loaded list", () => {
    const groups = groupReservationsByPage(
      [
        reservation("r1", "a", "Aline Martin", "Poussines"),
        reservation("r2", "b", "Bruno Petit", "Minimes"),
        reservation("r3", "a", "Aline Martin", "Benjamins"),
        reservation("r4", "a", "Aline Martin", "Cadets"),
      ],
      2,
    );

    expect(groups.map(({ coachId }) => coachId)).toEqual(["a", "b", "a"]);
  });
});
