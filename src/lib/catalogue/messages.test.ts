import { describe, expect, test } from "vitest";
import {
  availableCountLabel,
  colorsTakenMessage,
  editColorsTakenMessage,
  editLabelTakenMessage,
  labelTakenMessage,
  notEnoughAvailableMessage,
  refusalMessage,
  variantQuantityLabel,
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

describe("variantQuantityLabel", () => {
  test("counts one piece", () => {
    expect(variantQuantityLabel(1, 3)).toBe("1 disponible sur 3");
  });

  test("counts several pieces", () => {
    expect(variantQuantityLabel(2, 3)).toBe("2 disponibles sur 3");
  });
});

describe("refusalMessage", () => {
  test("names the refusal", () => {
    expect(refusalMessage("already-archived")).toBe(
      "Cet élément est déjà archivé.",
    );
  });

  test("falls back to the generic failure for an unknown status", () => {
    expect(refusalMessage("something-new")).toBe(
      "L’opération a échoué. Réessayez.",
    );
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
      "Cette taille existe déjà pour ce costume.",
    );
  });
});

describe("colorsTakenMessage", () => {
  test("points an archived colour twin to the restore button", () => {
    expect(
      colorsTakenMessage({ archived: true, label: "Rouge, Bleu marine" }),
    ).toBe(
      "La taille « Rouge, Bleu marine » existe déjà mais elle est archivée. Restaurez-la pour la réutiliser.",
    );
  });

  test("rejects an active colour twin", () => {
    expect(colorsTakenMessage({ archived: false, label: "" })).toBe(
      "Ces couleurs sont déjà celles d’une autre taille de ce costume.",
    );
  });
});

describe("editColorsTakenMessage", () => {
  test("points an archived colour twin to the archived list of its card", () => {
    expect(
      editColorsTakenMessage({ archived: true, label: "Rouge, Bleu marine" }),
    ).toBe(
      "La taille « Rouge, Bleu marine » existe déjà mais elle est archivée. Restaurez-la depuis les tailles archivées.",
    );
  });

  test("rejects an active colour twin", () => {
    expect(editColorsTakenMessage({ archived: false, label: "" })).toBe(
      "Ces couleurs sont déjà celles d’une autre taille de ce costume.",
    );
  });
});

describe("editLabelTakenMessage", () => {
  test("points an archived size to the archived list of its card", () => {
    expect(editLabelTakenMessage({ archived: true, label: "10 ans" })).toBe(
      "La taille « 10 ans » existe déjà mais elle est archivée. Restaurez-la depuis les tailles archivées.",
    );
  });

  test("rejects an active twin", () => {
    expect(editLabelTakenMessage({ archived: false, label: "10 ans" })).toBe(
      "Cette taille existe déjà pour ce costume.",
    );
  });
});
