import { describe, expect, test } from "vitest";
import {
  confirmBasketFieldErrors,
  confirmBasketSchema,
  lineOutcomeSchema,
  storedConfirmationSchema,
} from "@/lib/reservations/confirmation-schemas";

const variantId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f";
const otherVariantId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d60";

const basket = {
  teamName: "Poussines — numéro pirates",
  submissionId: "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d61",
  lines: [
    { variantId, quantity: 2 },
    { variantId: otherVariantId, quantity: 1 },
  ],
};

describe("confirmBasketSchema", () => {
  test("accepts a basket", () => {
    expect(confirmBasketSchema.parse(basket)).toEqual(basket);
  });

  test("normalizes the team or show", () => {
    expect(
      confirmBasketSchema.parse({
        ...basket,
        teamName: " Poussines\u00A0\u200B — pirates ",
      }).teamName,
    ).toBe("Poussines — pirates");
  });

  test.each(["", " ", "\u200B", "\u00A0", "\t\n", "\u0000", "\u0085"])(
    "refuses the blank team or show %j",
    (teamName) => {
      const result = confirmBasketSchema.safeParse({ ...basket, teamName });

      expect(result.error?.issues.map((issue) => issue.message)).toContain(
        "Saisissez l’équipe ou le spectacle.",
      );
    },
  );

  test("refuses a team or show that is too long", () => {
    const result = confirmBasketSchema.safeParse({
      ...basket,
      teamName: "a".repeat(101),
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "L’équipe ou le spectacle doit contenir au plus 100 caractères.",
    );
  });

  test("refuses a submission id that is not a uuid", () => {
    expect(
      confirmBasketSchema.safeParse({ ...basket, submissionId: "again" })
        .success,
    ).toBe(false);
  });

  test.each([
    ["zero", 0, "La quantité doit être supérieure à 0."],
    ["negative", -1, "La quantité doit être supérieure à 0."],
    ["fractional", 1.5, "La quantité doit être un nombre entier."],
    ["a form string", "2", "Saisissez une quantité."],
    ["above int4", 2_147_483_648, "La quantité est trop grande."],
  ])("refuses the %s quantity", (_name, quantity, message) => {
    const result = confirmBasketSchema.safeParse({
      ...basket,
      lines: [{ variantId, quantity }],
    });

    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      message,
    );
  });

  test("refuses an empty basket and one size twice", () => {
    expect(
      confirmBasketSchema
        .safeParse({ ...basket, lines: [] })
        .error?.issues.map((issue) => issue.message),
    ).toContain("Le panier est vide.");

    expect(
      confirmBasketSchema
        .safeParse({
          ...basket,
          lines: [
            { variantId, quantity: 1 },
            { variantId, quantity: 1 },
          ],
        })
        .error?.issues.map((issue) => issue.message),
    ).toContain("Chaque taille ne peut apparaître qu’une fois.");
  });

  test("refuses more than 100 lines, as a message about the whole basket", () => {
    const result = confirmBasketSchema.safeParse({
      ...basket,
      lines: Array.from({ length: 101 }, (_, index) => ({
        variantId: `01932f3e-7b2a-7c10-9d4e-${String(index + 1).padStart(12, "0")}`,
        quantity: 1,
      })),
    });
    if (result.success) {
      throw new Error("the schema accepted the oversized basket");
    }

    expect(result.error.issues.map((issue) => issue.message)).toEqual([
      "Le panier ne peut pas contenir plus de 100 tailles.",
    ]);
    // The refusal is about the basket as a whole, so the form shows it there.
    expect(confirmBasketFieldErrors(result.error)).toEqual({
      basket: "Le panier ne peut pas contenir plus de 100 tailles.",
    });
  });

  test("refuses a variant id that is not a uuid", () => {
    expect(
      confirmBasketSchema.safeParse({
        ...basket,
        lines: [{ variantId: "tutu", quantity: 1 }],
      }).success,
    ).toBe(false);
  });
});

describe("confirmBasketFieldErrors", () => {
  test("keeps the first message of each field of the form", () => {
    const result = confirmBasketSchema.safeParse({
      teamName: "",
      submissionId: basket.submissionId,
      lines: [{ variantId, quantity: 0 }],
    });
    if (result.success) {
      throw new Error("the schema accepted the form");
    }

    expect(confirmBasketFieldErrors(result.error)).toEqual({
      teamName: "Saisissez l’équipe ou le spectacle.",
      lines: ["La quantité doit être supérieure à 0."],
    });
  });

  test("puts a message about the basket as a whole under its own field", () => {
    expect(
      confirmBasketFieldErrors({
        issues: [{ path: ["lines"], message: "Le panier est vide." }],
      }),
    ).toEqual({ basket: "Le panier est vide." });

    expect(
      confirmBasketFieldErrors({
        issues: [{ path: ["lines", 1, "quantity"], message: "trop peu" }],
      }),
    ).toEqual({ lines: [undefined, "trop peu"] });
  });

  test("ignores a path that no field shows", () => {
    expect(
      confirmBasketFieldErrors({
        issues: [
          { path: ["submissionId"], message: "bad id" },
          { path: ["lines", 0, "variantId"], message: "bad variant" },
          { path: ["team"], message: "no such field" },
        ],
      }),
    ).toEqual({});
  });
});

describe("the stored confirmation result", () => {
  test("parses what a confirmation wrote", () => {
    expect(
      storedConfirmationSchema.parse({
        lines: [
          {
            status: "booked",
            variantId,
            label: "7 ans",
            quantity: 2,
          },
          {
            status: "short",
            variantId: otherVariantId,
            label: "XS",
            requested: 4,
            available: 1,
          },
          { status: "archived", variantId, label: "S" },
          { status: "not-found", variantId: otherVariantId },
        ],
      }).lines,
    ).toHaveLength(4);
  });

  test("refuses an outcome that is not one of the four", () => {
    expect(
      lineOutcomeSchema.safeParse({
        status: "perhaps",
        variantId,
      }).success,
    ).toBe(false);
    expect(storedConfirmationSchema.safeParse({ lines: "none" }).success).toBe(
      false,
    );
  });
});
