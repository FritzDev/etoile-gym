import { describe, expect, test } from "vitest";
import {
  accountLinkedMessage,
  accountUnlinkedMessage,
  teamDeactivatedMessage,
  teamNameTakenMessage,
  teamReactivatedMessage,
  teamRefusalMessage,
} from "@/lib/teams/messages";

describe("the words of the team screens", () => {
  test("a name already used says whether its team is deactivated", () => {
    expect(teamNameTakenMessage(false)).toBe("Une équipe porte déjà ce nom.");
    expect(teamNameTakenMessage(true)).toContain("Réactivez-la");
  });

  test.each([
    ["not-found", "Cette équipe est introuvable."],
    ["already-deactivated", "Cette équipe est déjà désactivée."],
    ["not-deactivated", "Cette équipe n’est pas désactivée."],
    ["invalid", "La demande n’est pas valable. Rechargez la page."],
    ["failed", "L’opération a échoué. Réessayez."],
    ["stale", "Cette équipe a été modifiée entre-temps."],
    ["team-inactive", "Cette équipe est désactivée."],
    ["account-unavailable", "Ce coach est introuvable"],
    ["already-linked", "Ce coach est déjà rattaché"],
    ["not-linked", "Ce coach n’est pas rattaché"],
  ] as const)("explains the %s refusal", (status, message) => {
    expect(teamRefusalMessage(status)).toContain(message);
  });

  test("deactivation and reactivation say what changes for the coaches", () => {
    expect(teamDeactivatedMessage).toContain("n’est plus proposée");
    expect(teamDeactivatedMessage).toContain("réservations déjà faites");
    expect(teamReactivatedMessage).toContain("coachs rattachés");
    expect(teamReactivatedMessage).toContain("de nouveau la choisir");
  });

  test("linking and unlinking say what happened, and what unlink keeps", () => {
    expect(accountLinkedMessage).toContain("Coach rattaché");
    expect(accountUnlinkedMessage).toContain("Coach retiré");
    expect(accountUnlinkedMessage).toContain("réservations déjà faites");
  });
});
