// Shared by the colour screens in the browser and their Server Actions.
// docs/DECISIONS.md, 036: a colour name has one spelling, is never blank, holds
// at most 50 characters, and is unique ignoring case and accents. The swatch is
// a #rrggbb, stored lowercase.
import { z } from "zod";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";

export const colourNameSchema = z
  .string({ error: "Saisissez le nom de la couleur." })
  .transform(normalizeCostumeText)
  .pipe(
    z.string().min(1, { error: "Saisissez le nom de la couleur." }).max(50, {
      error: "Le nom de la couleur doit contenir au plus 50 caractères.",
    }),
  );

// A native colour input sends #rrggbb; a typed one may use uppercase.
export const colourHexSchema = z
  .string({ error: "Choisissez une nuance au format #rrggbb." })
  .transform((value) => value.trim().toLowerCase())
  .pipe(
    z.string().regex(/^#[0-9a-f]{6}$/, {
      error: "Choisissez une nuance au format #rrggbb.",
    }),
  );

// PostgreSQL stores this as int4: a larger number fails the write, so the form
// refuses it with the name of the field.
const largestInteger = 2_147_483_647;

export const colourSortOrderSchema = z.preprocess(
  (value) => {
    if (typeof value !== "string") {
      return value;
    }
    const trimmed = value.trim();
    return trimmed === "" ? undefined : Number(trimmed);
  },
  z
    .number({ error: "Saisissez un ordre." })
    .int({ error: "Saisissez un ordre." })
    .min(0, { error: "L’ordre ne peut pas être négatif." })
    .max(largestInteger, { error: "L’ordre est trop grand." }),
);

export const colourSchema = z.object({
  name: colourNameSchema,
  hex: colourHexSchema,
  sortOrder: colourSortOrderSchema,
});

export const colourIdSchema = z.uuid();
export const colourTargetSchema = z.object({ colourId: colourIdSchema });

export const colourUpdateSchema = colourSchema.extend({
  colourId: colourIdSchema,
});

export type ColourErrors = {
  name?: string;
  hex?: string;
  sortOrder?: string;
};

const errorFields = ["name", "hex", "sortOrder"] as const;

// The first message for each field of the colour forms.
export function colourFieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: ColourErrors = {};
  for (const { path, message } of error.issues) {
    const [field] = path;
    if (
      typeof field === "string" &&
      (errorFields as readonly string[]).includes(field)
    ) {
      errors[field as keyof ColourErrors] ??= message;
    }
  }
  return errors;
}
