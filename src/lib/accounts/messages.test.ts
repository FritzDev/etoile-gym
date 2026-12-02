import { describe, expect, test } from "vitest";
import type { AccountSummary } from "@/lib/accounts/accounts";
import {
  emailTakenMessage,
  linkKindFor,
  linkStatus,
  refusalMessage,
  stateLabels,
} from "@/lib/accounts/messages";

const account: AccountSummary = {
  id: "id",
  name: "Camille Exemple",
  email: "coach@example.com",
  role: "COACH",
  state: "waiting",
  teams: [],
  link: null,
  version: "2026-11-29T10:00:00.000Z",
};
const expiresAt = new Date("2026-12-06T16:30:00Z");

test("the three states have the glossary's words", () => {
  expect(stateLabels).toEqual({
    waiting: "En attente d’activation",
    active: "Actif",
    deactivated: "Désactivé",
  });
});

test("only an active account gets a reset link", () => {
  expect(linkKindFor("waiting")).toBe("activation");
  expect(linkKindFor("active")).toBe("reset");
  // What it will need once reactivated.
  expect(linkKindFor("deactivated")).toBe("activation");
});

describe("linkStatus", () => {
  test("says nothing without a link", () => {
    expect(linkStatus(account)).toBeNull();
  });

  test.each([
    [
      "waiting",
      false,
      "Lien d’activation en attente, valable jusqu’au 6 décembre 2026 à 17:30",
    ],
    [
      "active",
      false,
      "Lien de réinitialisation en attente, valable jusqu’au 6 décembre 2026 à 17:30",
    ],
    [
      "waiting",
      true,
      "Lien d’activation expiré depuis le 6 décembre 2026 à 17:30",
    ],
  ] as const)("describes a link: %s, expired %s", (state, expired, text) => {
    expect(
      linkStatus({ ...account, state, link: { expiresAt, expired } }),
    ).toBe(text);
  });
});

test("an email used by a deactivated account says what to do", () => {
  expect(emailTakenMessage(false)).toBe(
    "Un compte utilise déjà cette adresse e-mail.",
  );
  expect(emailTakenMessage(true)).toContain("Réactivez-le.");
});

test("the last admin refusal is explained", () => {
  expect(refusalMessage("last-admin")).toBe(
    "Impossible : c’est le dernier gestionnaire actif.",
  );
});
