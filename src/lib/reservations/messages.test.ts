import { describe, expect, test } from "vitest";
import {
  type RefusalStatus,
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
    expect(refusalMessage("stale")).toBe(
      "Cette réservation a été modifiée entre-temps. Rechargez la page.",
    );
  });

  test("says the line was already removed", () => {
    expect(refusalMessage("already-removed")).toBe(
      "Cette ligne a déjà été retirée. Rechargez la page.",
    );
  });

  test("says the line is not one of the reservation's, naming the line", () => {
    expect(refusalMessage("line-not-found")).toBe(
      "Cette ligne n’est pas dans cette réservation. Rechargez la page.",
    );
  });

  test("says why a raise could not be booked", () => {
    expect(refusalMessage("window-closed")).toBe(
      "La période de réservation est fermée : la quantité ne peut plus être augmentée.",
    );
    expect(refusalMessage("team-unavailable")).toBe(
      "Votre compte n’est plus rattaché à cette équipe, ou elle est désactivée.",
    );
    expect(refusalMessage("archived")).toBe(
      "Cet article est archivé : sa quantité ne peut plus être augmentée.",
    );
    expect(refusalMessage("short")).toBe(
      "Il n’y a pas assez de stock disponible pour cette taille.",
    );
  });

  test("says the reservation is not out any more, or its form is stale", () => {
    expect(refusalMessage("not-checked-out")).toBe(
      "Cette réservation n’est plus marquée sortie. Rechargez la page.",
    );
    expect(refusalMessage("invalid-lines")).toBe(
      "Le formulaire ne correspond plus à cette réservation. Rechargez la page.",
    );
  });

  test("words the refusals the Server Actions add themselves", () => {
    expect(refusalMessage("invalid")).toBe(
      "La demande n’est pas valable. Rechargez la page.",
    );
    expect(refusalMessage("failed")).toBe("L’opération a échoué. Réessayez.");
  });

  // The parameter is the union of the actions' refusal statuses, so a status
  // without a message, or a misspelt one, does not compile: this list names
  // them all, and the Record in messages.ts has one message for each.
  test("has a message for every refusal status", () => {
    const statuses: RefusalStatus[] = [
      "signed-out",
      "forbidden",
      "invalid",
      "failed",
      "not-found",
      "not-reserved",
      "stale",
      "not-checked-out",
      "already-removed",
      "line-not-found",
      "invalid-lines",
      "window-closed",
      "team-unavailable",
      "archived",
      "short",
    ];
    for (const status of statuses) {
      expect(refusalMessage(status).trim()).not.toBe("");
    }
  });
});
