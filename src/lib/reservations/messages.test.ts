import { describe, expect, test } from "vitest";
import {
  refusalMessage,
  reservationStatusLabels,
} from "@/lib/reservations/messages";

describe("reservationStatusLabels", () => {
  test("names the four statuses as the glossary does", () => {
    expect(reservationStatusLabels).toEqual({
      RESERVED: "Réservé",
      CHECKED_OUT: "Sorti",
      RETURNED: "Rendu",
      CANCELLED: "Annulé",
    });
  });
});

describe("refusalMessage", () => {
  test("says the reservation is not the caller's or is gone", () => {
    expect(refusalMessage("not-found")).toBe(
      "Réservation introuvable. Rechargez la page.",
    );
  });

  test("says the reservation changed while the screen was shown", () => {
    expect(refusalMessage("not-reserved")).toBe(
      "Cette réservation n’est plus réservée. Rechargez la page.",
    );
  });

  test("says the line was already removed", () => {
    expect(refusalMessage("already-removed")).toBe(
      "Cette ligne a déjà été retirée. Rechargez la page.",
    );
  });

  test("falls back to the generic failure for an unknown status", () => {
    expect(refusalMessage("something-new")).toBe(
      "L’opération a échoué. Réessayez.",
    );
  });
});
