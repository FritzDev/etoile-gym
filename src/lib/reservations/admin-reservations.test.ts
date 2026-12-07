// The parts of the admin reservations engine that need no database: reading
// the filters out of the address.
import { describe, expect, test } from "vitest";
import {
  type AdminReservationFilters,
  type AdminReservationStatusCounts,
  hasActiveAdminFilters,
  parseAdminReservationFilters,
  readAdminReservationsEmpty,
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

describe("readAdminReservationsEmpty", () => {
  const filters = (
    overrides: Partial<AdminReservationFilters> = {},
  ): AdminReservationFilters => ({
    status: "RESERVED",
    search: "",
    teamId: null,
    ...overrides,
  });
  const counts = (
    overrides: Partial<AdminReservationStatusCounts> = {},
  ): AdminReservationStatusCounts => ({
    RESERVED: 0,
    CHECKED_OUT: 0,
    RETURNED: 0,
    CANCELLED: 0,
    ...overrides,
  });

  test("says nothing was booked when no status holds a reservation", () => {
    expect(readAdminReservationsEmpty(filters(), counts())).toBe("none");
  });

  test("says there is nothing to hand out while other statuses hold some", () => {
    // The screen opens on « À remettre » and the admin set no filter: telling
    // them to change one would be wrong.
    expect(readAdminReservationsEmpty(filters(), counts({ RETURNED: 2 }))).toBe(
      "other-statuses",
    );
  });

  test("names the filters when a search or a team leaves nothing", () => {
    expect(
      readAdminReservationsEmpty(
        filters({ search: "tutu" }),
        counts({ RETURNED: 2 }),
      ),
    ).toBe("filtered");
    expect(
      readAdminReservationsEmpty(
        filters({ teamId: "team" }),
        counts({ RESERVED: 1 }),
      ),
    ).toBe("filtered");
  });

  test("names the filters when a chosen status is empty", () => {
    expect(
      readAdminReservationsEmpty(
        filters({ status: "CANCELLED" }),
        counts({ RESERVED: 1 }),
      ),
    ).toBe("filtered");
  });
});
