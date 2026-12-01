// Shared by the basket form in the browser (T012) and the Server Action that
// confirms a basket. The text rules follow docs/DECISIONS.md, 028: one
// spelling, no invisible characters, no blank team or show.
import { z } from "zod";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";

// PostgreSQL stores quantities as int4: a larger number fails the write, so
// the form refuses it with the name of the field.
export const largestQuantity = 2_147_483_647;
// The confirmation refuses more lines than this, so the basket never holds more.
export const largestBasketLineCount = 100;

export const teamNameSchema = z
  .string({ error: "Saisissez l’équipe ou le spectacle." })
  .transform(normalizeCostumeText)
  .pipe(
    z
      .string()
      .min(1, { error: "Saisissez l’équipe ou le spectacle." })
      .max(100, {
        error: "L’équipe ou le spectacle doit contenir au plus 100 caractères.",
      }),
  );

// Created by the phone for one basket submission and never shown
// (docs/GLOSSARY.md): a bad one is a broken request, not a field to correct.
export const submissionIdSchema = z.uuid();

export const basketLineInputSchema = z.object({
  variantId: z.uuid(),
  quantity: z
    .number({ error: "Saisissez une quantité." })
    .int({ error: "La quantité doit être un nombre entier." })
    .min(1, { error: "La quantité doit être supérieure à 0." })
    .max(largestQuantity, { error: "La quantité est trop grande." }),
});

export const confirmBasketSchema = z.object({
  teamName: teamNameSchema,
  submissionId: submissionIdSchema,
  // One line costs several queries inside the single transaction that holds
  // the booking window row FOR SHARE: without an upper bound a coach (or a
  // script with a coach session) could hold that lock, and an admin closing
  // booking with it, for as long as the transaction allows.
  lines: z
    .array(basketLineInputSchema)
    .min(1, { error: "Le panier est vide." })
    .max(largestBasketLineCount, {
      error: `Le panier ne peut pas contenir plus de ${largestBasketLineCount} tailles.`,
    })
    .refine(
      (lines) =>
        new Set(lines.map(({ variantId }) => variantId)).size === lines.length,
      { error: "Chaque taille ne peut apparaître qu’une fois." },
    ),
});

export type BasketLineInput = z.infer<typeof basketLineInputSchema>;
export type ConfirmBasketInput = z.infer<typeof confirmBasketSchema>;

export type ConfirmBasketErrors = {
  teamName?: string;
  // One message at each line's place, when a line alone is wrong.
  lines?: string[];
  // The basket as a whole: empty, or one size twice.
  basket?: string;
};

// The first message for each field of the basket form. A message about the
// basket as a whole goes to "basket"; a bad variant id or submission id is
// mapped by no one, so the action answers with its generic refusal.
export function confirmBasketFieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: ConfirmBasketErrors = {};
  for (const { path, message } of error.issues) {
    const [field, index, part] = path;
    if (field === "teamName") {
      errors.teamName ??= message;
    } else if (field === "lines" && typeof index === "number") {
      if (part === "quantity") {
        errors.lines ??= [];
        errors.lines[index] ??= message;
      }
    } else if (field === "lines") {
      errors.basket ??= message;
    }
  }
  return errors;
}

// What one basket line became. "short" says what is left; "archived" is the
// line's variant or its model; "not-found" is a variant that no longer exists.
export const lineOutcomeSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("booked"),
    variantId: z.uuid(),
    label: z.string(),
    quantity: z.number().int().positive(),
  }),
  z.object({
    status: z.literal("short"),
    variantId: z.uuid(),
    label: z.string(),
    requested: z.number().int().positive(),
    available: z.number().int().min(0),
  }),
  z.object({
    status: z.literal("archived"),
    variantId: z.uuid(),
    label: z.string(),
  }),
  z.object({
    status: z.literal("not-found"),
    variantId: z.uuid(),
  }),
]);

export type LineOutcome = z.infer<typeof lineOutcomeSchema>;

// What a confirmation answered, stored with the reservation and returned again
// for the same submission id (stock rule 5). Reading it back goes through the
// same schema, so a stored answer no one can parse is an error, not a guess.
export const storedConfirmationSchema = z.object({
  lines: z.array(lineOutcomeSchema),
});

export type StoredConfirmation = z.infer<typeof storedConfirmationSchema>;
