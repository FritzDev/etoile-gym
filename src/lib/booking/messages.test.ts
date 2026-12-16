import { describe, expect, test } from "vitest";
import type { BookingWindowStatus } from "@/lib/booking/booking-window";
import {
  bookingWindowChip,
  bookingWindowClosedByHandMessage,
  bookingWindowPeriodMessage,
  bookingWindowShortLabel,
  bookingWindowStateLabel,
  bookingWindowStatusMessage,
  type RefusalStatus,
  refusalMessage,
} from "@/lib/booking/messages";

const window = {
  opensAt: new Date("2026-01-10T07:00:00.000Z"),
  closesAt: new Date("2026-01-20T17:00:00.000Z"),
  closedAt: null,
};

describe("bookingWindowStatusMessage", () => {
  test("says when booking has never been opened", () => {
    expect(
      bookingWindowStatusMessage({ state: "not-configured", window: null }),
    ).toBe("Les réservations ne sont pas encore ouvertes.");
  });

  test("gives the opening time before it opens", () => {
    expect(bookingWindowStatusMessage({ state: "not-open", window })).toBe(
      "Les réservations ouvrent le 10 janvier 2026 à 08:00.",
    );
  });

  test("gives the closing time while it is open", () => {
    expect(bookingWindowStatusMessage({ state: "open", window })).toBe(
      "Les réservations sont ouvertes jusqu’au 20 janvier 2026 à 18:00.",
    );
  });

  test("says that booking is closed", () => {
    const status: BookingWindowStatus = {
      state: "closed",
      window: { ...window, closedAt: new Date("2026-01-15T10:00:00.000Z") },
    };
    expect(bookingWindowStatusMessage(status)).toBe(
      "Les réservations sont fermées.",
    );
  });
});

describe("the home card's words", () => {
  test("names each state in words", () => {
    expect(bookingWindowStateLabel("not-configured")).toBe(
      "Réservations fermées",
    );
    expect(bookingWindowStateLabel("not-open")).toBe("Ouverture à venir");
    expect(bookingWindowStateLabel("open")).toBe("Réservations ouvertes");
    expect(bookingWindowStateLabel("closed")).toBe("Réservations fermées");
  });

  test("shows both dates of the period in Paris time", () => {
    expect(bookingWindowPeriodMessage(window)).toBe(
      "Période de réservation : du 10 janvier 2026 à 08:00 au 20 janvier 2026 à 18:00.",
    );
  });

  test("dates a window an admin closed by hand", () => {
    expect(
      bookingWindowClosedByHandMessage(new Date("2026-01-15T10:00:00.000Z")),
    ).toBe("Fermées par un gestionnaire le 15 janvier 2026 à 11:00.");
  });
});

describe("bookingWindowChip", () => {
  test("names every state, with its tone", () => {
    expect(
      bookingWindowChip({ state: "not-configured", window: null }),
    ).toEqual({ label: "Période à régler", tone: "warning" });
    expect(bookingWindowChip({ state: "not-open", window })).toEqual({
      label: "Ouverture le 10 janvier 2026",
      tone: "information",
    });
    expect(bookingWindowChip({ state: "open", window })).toEqual({
      label: "Réservations ouvertes",
      tone: "success",
    });
    expect(
      bookingWindowChip({
        state: "closed",
        window: { ...window, closedAt: new Date("2026-01-15T10:00:00.000Z") },
      }),
    ).toEqual({ label: "Réservations fermées", tone: "neutral" });
  });
});

describe("bookingWindowShortLabel", () => {
  test("gives the state in one word", () => {
    expect(
      bookingWindowShortLabel({ state: "not-configured", window: null }),
    ).toBe("À régler");
    expect(bookingWindowShortLabel({ state: "not-open", window })).toBe(
      "À venir",
    );
    expect(bookingWindowShortLabel({ state: "open", window })).toBe("Ouverte");
    expect(
      bookingWindowShortLabel({
        state: "closed",
        window: { ...window, closedAt: new Date("2026-01-15T10:00:00.000Z") },
      }),
    ).toBe("Fermée");
  });
});

describe("refusalMessage", () => {
  test("names the refusal", () => {
    expect(refusalMessage("not-found")).toBe(
      "La période de réservation n’est pas réglée. Enregistrez d’abord ses dates.",
    );
  });

  // The parameter is the union of the actions' refusal statuses, so a status
  // without a message, or a misspelt one, does not compile: this Record names
  // them all, and a status missing here fails to compile too.
  test("has a message for every refusal status", () => {
    const statuses: Record<RefusalStatus, true> = {
      "signed-out": true,
      forbidden: true,
      invalid: true,
      failed: true,
      "not-found": true,
    };
    for (const status of Object.keys(statuses) as RefusalStatus[]) {
      expect(refusalMessage(status).trim()).not.toBe("");
    }
  });
});
