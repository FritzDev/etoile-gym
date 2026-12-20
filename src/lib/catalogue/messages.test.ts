import { describe, expect, test } from "vitest";
import {
  availableCountLabel,
  categoryNameTakenMessage,
  categoryRefusalMessage,
  colourNameTakenMessage,
  colourRefusalMessage,
  editLabelTakenMessage,
  labelTakenMessage,
  notEnoughAvailableMessage,
  type RefusalStatus,
  refusalMessage,
  stockOutMessage,
} from "@/lib/catalogue/messages";

describe("availableCountLabel", () => {
  test("is singular for one piece", () => {
    expect(availableCountLabel(1, null)).toBe("1 disponible");
  });

  test("is plural above one, and names the size", () => {
    expect(availableCountLabel(2, "10 ans")).toBe("2 disponibles en 10 ans");
  });

  test("shows zero as plural", () => {
    expect(availableCountLabel(0, null)).toBe("0 disponible");
  });

  test("names the colour on its own, in the colour's words", () => {
    expect(availableCountLabel(2, null, "Bleu marine")).toBe(
      "2 disponibles en bleu marine",
    );
  });

  test("names the size and the colour when both are selected", () => {
    expect(availableCountLabel(3, "7 ans", "Rouge")).toBe(
      "3 disponibles en 7 ans, rouge",
    );
  });
});

describe("refusalMessage", () => {
  test("names the refusal", () => {
    expect(refusalMessage("already-archived")).toBe(
      "Cet élément est déjà archivé.",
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
      "already-archived": true,
      "already-active": true,
      "model-not-found": true,
      "model-archived": true,
      "color-unavailable": true,
      "category-unavailable": true,
      "colour-required": true,
      "colour-not-allowed": true,
      "colour-not-of-article": true,
      "colour-in-use": true,
      "already-set": true,
      "no-colour": true,
      "sizes-changed": true,
    };
    for (const status of Object.keys(statuses) as RefusalStatus[]) {
      expect(refusalMessage(status).trim()).not.toBe("");
    }
  });
});

describe("stockOutMessage", () => {
  test("says how much is out", () => {
    expect(stockOutMessage(1)).toBe(
      "Impossible de changer le mode de stock : 1 pièce en réservation ou en prêt. Attendez leur retour.",
    );
    expect(stockOutMessage(4)).toContain("4 pièces");
  });
});

describe("notEnoughAvailableMessage", () => {
  test("says how much is booked", () => {
    expect(notEnoughAvailableMessage(2)).toBe(
      "Impossible : 2 pièces en réservation. Le stock total ne peut pas descendre sous 2.",
    );
  });
});

describe("labelTakenMessage", () => {
  test("points an archived size to the restore button", () => {
    expect(labelTakenMessage({ archived: true, label: "10 ans" })).toBe(
      "La taille « 10 ans » existe déjà mais elle est archivée. Restaurez-la pour la réutiliser.",
    );
  });

  test("rejects an active twin", () => {
    expect(labelTakenMessage({ archived: false, label: "10 ans" })).toBe(
      "Cette taille existe déjà pour cet article.",
    );
  });
});

describe("colourRefusals", () => {
  test("names a colour refusal and its name-taken cases", () => {
    expect(colourRefusalMessage("not-found")).toBe(
      "Cette couleur est introuvable.",
    );
    expect(colourNameTakenMessage(false)).toBe(
      "Une couleur porte déjà ce nom.",
    );
    expect(colourNameTakenMessage(true)).toBe(
      "Une couleur désactivée porte déjà ce nom. Réactivez-la pour la réutiliser.",
    );
  });
});

describe("editLabelTakenMessage", () => {
  test("points an archived size to the archived status filter", () => {
    expect(editLabelTakenMessage({ archived: true, label: "10 ans" })).toBe(
      "La taille « 10 ans » existe déjà mais elle est archivée. Restaurez-la depuis la liste des tailles en choisissant le statut « Archivées ».",
    );
  });

  test("rejects an active twin", () => {
    expect(editLabelTakenMessage({ archived: false, label: "10 ans" })).toBe(
      "Cette taille existe déjà pour cet article.",
    );
  });
});

describe("categoryRefusals", () => {
  test("names a category refusal and its name-taken cases", () => {
    expect(categoryRefusalMessage("first-category")).toBe(
      "C’est déjà la première catégorie.",
    );
    expect(categoryNameTakenMessage(false)).toBe(
      "Une catégorie porte déjà ce nom.",
    );
    expect(categoryNameTakenMessage(true)).toBe(
      "Une catégorie désactivée porte déjà ce nom. Réactivez-la pour la réutiliser.",
    );
  });
});
