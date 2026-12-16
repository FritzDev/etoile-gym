// The next action of a reservation, shared by the list and the handout screen
// so a row's label and the detail it opens cannot disagree.
import { describe, expect, test } from "vitest";
import type { ReservationStatus } from "@/generated/prisma/enums";
import {
  nextAdminReservationAction,
  openReservationLines,
  reservationActionLabel,
} from "@/lib/reservations/reservation-actions";

const line = (removed: boolean) => ({
  removedAt: removed ? new Date("2026-01-01T10:00:00Z") : null,
});

const reservation = (status: ReservationStatus, removed: boolean[]) => ({
  status,
  lines: removed.map(line),
});

describe("openReservationLines", () => {
  test("keeps the lines the coach did not remove", () => {
    const lines = [line(false), line(true)];
    expect(openReservationLines(lines)).toEqual([lines[0]]);
  });
});

describe("nextAdminReservationAction", () => {
  test("hands out a reserved reservation", () => {
    expect(nextAdminReservationAction(reservation("RESERVED", [false]))).toBe(
      "check-out",
    );
  });

  test("records the return of a checked-out reservation with a line open", () => {
    expect(
      nextAdminReservationAction(reservation("CHECKED_OUT", [false])),
    ).toBe("return");
  });

  test("only looks at a checked-out reservation left without an open line", () => {
    expect(nextAdminReservationAction(reservation("CHECKED_OUT", [true]))).toBe(
      "view",
    );
  });

  test("only looks at a returned or cancelled reservation", () => {
    expect(nextAdminReservationAction(reservation("RETURNED", [false]))).toBe(
      "view",
    );
    expect(nextAdminReservationAction(reservation("CANCELLED", [false]))).toBe(
      "view",
    );
  });
});

describe("reservationActionLabel", () => {
  test("names the action the detail screen offers", () => {
    expect(reservationActionLabel(reservation("RESERVED", [false]))).toBe(
      "Marquer sorti",
    );
    expect(reservationActionLabel(reservation("CHECKED_OUT", [false]))).toBe(
      "Enregistrer le retour",
    );
    expect(reservationActionLabel(reservation("CHECKED_OUT", [true]))).toBe(
      "Voir",
    );
    expect(reservationActionLabel(reservation("RETURNED", [false]))).toBe(
      "Voir",
    );
  });
});
