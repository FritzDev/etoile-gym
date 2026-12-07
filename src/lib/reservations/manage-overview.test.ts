// The parts of the Gestion hub that need no database: the counters from the
// grouped count, which statuses still need an action, and the row's shape.
import { describe, expect, test } from "vitest";
import {
  countersFrom,
  isActionStatus,
  type ManageActionReservation,
  toManageActionReservation,
} from "@/lib/reservations/manage-overview";

describe("countersFrom", () => {
  test("reads each counter, and a status no row uses as zero", () => {
    expect(
      countersFrom(
        [
          { status: "RESERVED", count: 6 },
          { status: "CHECKED_OUT", count: 4 },
          { status: "RETURNED", count: 11 },
        ],
        2,
      ),
    ).toEqual({ reserved: 6, checkedOut: 4, returned: 11, losses: 2 });
  });

  test("counts nothing on an empty database", () => {
    expect(countersFrom([], 0)).toEqual({
      reserved: 0,
      checkedOut: 0,
      returned: 0,
      losses: 0,
    });
  });
});

describe("isActionStatus", () => {
  test("keeps the two statuses that still wait for someone", () => {
    expect(isActionStatus("RESERVED")).toBe(true);
    expect(isActionStatus("CHECKED_OUT")).toBe(true);
    expect(isActionStatus("RETURNED")).toBe(false);
    expect(isActionStatus("CANCELLED")).toBe(false);
  });
});

describe("toManageActionReservation", () => {
  test("shows the team, the coach and what is still to give", () => {
    const row: Parameters<typeof toManageActionReservation>[0] = {
      id: "reservation-1",
      status: "CHECKED_OUT",
      teamName: "Poussines pirates",
      createdAt: new Date("2026-11-01T10:00:00.000Z"),
      coach: { name: "Aline Martin" },
      lines: [
        { quantity: 2, variant: { costumeModelId: "model-1" } },
        { quantity: 3, variant: { costumeModelId: "model-1" } },
        { quantity: 1, variant: { costumeModelId: "model-2" } },
      ],
    };

    expect(toManageActionReservation(row)).toEqual({
      id: "reservation-1",
      status: "CHECKED_OUT",
      teamName: "Poussines pirates",
      coachName: "Aline Martin",
      createdAt: new Date("2026-11-01T10:00:00.000Z"),
      pieces: 6,
      modelCount: 2,
    } satisfies ManageActionReservation);
  });

  test("shows no piece and no model for a reservation with nothing left", () => {
    expect(
      toManageActionReservation({
        id: "reservation-2",
        status: "RESERVED",
        teamName: "Minimes",
        createdAt: new Date("2026-11-02T10:00:00.000Z"),
        coach: { name: "Bruno Petit" },
        lines: [],
      }),
    ).toMatchObject({ pieces: 0, modelCount: 0 });
  });
});
