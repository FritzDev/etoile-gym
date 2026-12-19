// Shared by the catalogue forms in the browser and their Server Actions. The
// text rules follow docs/DECISIONS.md, 028: one spelling and no invisibles for
// a name. A size is a value of the fixed list of its type (decision 035), and
// colours belong to the costume model (decision 045).
import { z } from "zod";
import type { SizeType } from "@/generated/prisma/enums";
import { largestColourCount } from "@/lib/catalogue/colors";
import { isSizeValue } from "@/lib/catalogue/sizes";
import { normalizeNameText } from "@/lib/core/name-text";

// A form sends the stable id of a category row, never its name
// (docs/DECISIONS.md, 067). An unknown or old value is ignored by the pages
// that read the address; the Server Actions refuse it.
export const categorySchema = z.uuid({
  error: "Choisissez une catégorie.",
});

// A form sends the stable id of a colour row, never its name.
export const colorSchema = z.uuid({
  error: "Choisissez une couleur de la liste.",
});

const sizeTypeSchema = z.enum(
  ["AGE", "LETTER", "NUMBER", "ONE_SIZE", "CUSTOM", "NONE"],
  { error: "Choisissez un type de taille." },
);

function costumeText(max: number, required: string, tooLong: string) {
  return z
    .string({ error: required })
    .transform(normalizeNameText)
    .pipe(z.string().min(1, { error: required }).max(max, { error: tooLong }));
}

const costumeModelNameSchema = costumeText(
  100,
  "Saisissez un nom.",
  "Le nom doit contenir au plus 100 caractères.",
);

// The chosen value of the fixed list of the variant's type. Everything is
// normalised here; the shared check below refuses a value outside the list.
const variantSizeValueSchema = z
  .string({ error: "Choisissez une taille." })
  .nullish()
  .transform((value) => (value ?? "").trim())
  .pipe(z.string().min(1, { error: "Choisissez une taille." }));

// PostgreSQL stores these as int4: a larger number fails the write, so the
// form refuses it with the name of the field.
const largestInteger = 2_147_483_647;

function wholeNumber(message: string, negative: string, tooLarge: string) {
  return z.preprocess(
    (value) => {
      if (typeof value !== "string") {
        return value;
      }
      const trimmed = value.trim();
      return trimmed === "" ? undefined : Number(trimmed);
    },
    z
      .number({ error: message })
      .int({ error: message })
      .min(0, { error: negative })
      .max(largestInteger, { error: tooLarge }),
  );
}

const sortOrderSchema = wholeNumber(
  "Saisissez un ordre.",
  "L’ordre ne peut pas être négatif.",
  "L’ordre est trop grand.",
);
const quantitySchema = wholeNumber(
  "Saisissez une quantité.",
  "La quantité ne peut pas être négative.",
  "La quantité est trop grande.",
);

// A form sends one colour id per checked colour. Duplicates are dropped, so a
// crafted request stores each colour once; the screens sort by the list's
// order when they read the rows back.
const colorListSchema = z
  .array(colorSchema, { error: "Choisissez une couleur de la liste." })
  .max(largestColourCount, {
    error: `Un article ne peut pas porter plus de ${largestColourCount} couleurs.`,
  })
  .transform((values) => [...new Set(values)]);

const modelDetailsSchema = z.object({
  name: costumeModelNameSchema,
  category: categorySchema,
});

// A new costume may send no colour at all.
export const costumeModelSchema = modelDetailsSchema.extend({
  colors: colorListSchema.optional().transform((values) => values ?? []),
});

export const costumeModelIdSchema = z.uuid();
const variantIdSchema = z.uuid();

export const costumeModelTargetSchema = z.object({
  costumeModelId: costumeModelIdSchema,
});

// An edit replaces the model's colours, so it must state them: a request
// without this field (`undefined`) is refused instead of deleting every stored
// colour. An empty array is a model with no colour.
export const costumeModelUpdateSchema = modelDetailsSchema.extend({
  costumeModelId: costumeModelIdSchema,
  colors: colorListSchema,
});

const variantDetailsSchema = z.object({
  sizeValue: variantSizeValueSchema,
  sizeType: sizeTypeSchema,
  sortOrder: sortOrderSchema,
  totalQty: quantitySchema,
});

export const variantTargetSchema = z.object({ variantId: variantIdSchema });

// Every variant has a size value from its type's list (decision 045).
function variantNeeded(
  data: { sizeType: SizeType; sizeValue: string },
  context: z.RefinementCtx,
) {
  if (!isSizeValue(data.sizeType, data.sizeValue)) {
    context.addIssue({
      code: "custom",
      path: ["sizeValue"],
      message: "Choisissez une taille de la liste de ce type.",
    });
  }
}

export const newVariantSchema = variantDetailsSchema
  .extend({ costumeModelId: costumeModelIdSchema })
  .superRefine(variantNeeded);

export const variantUpdateSchema = variantDetailsSchema
  .extend({
    variantId: variantIdSchema,
    // The total the form showed when it was loaded. Only the difference is
    // written, so a reservation made since then keeps its effect on stock.
    previousTotal: quantitySchema,
  })
  .superRefine(variantNeeded);

export type CatalogueErrors = {
  name?: string;
  sizeValue?: string;
  category?: string;
  sizeType?: string;
  colors?: string;
  sortOrder?: string;
  totalQty?: string;
  previousTotal?: string;
};

const errorFields = [
  "name",
  "sizeValue",
  "category",
  "sizeType",
  "colors",
  "sortOrder",
  "totalQty",
  "previousTotal",
] as const;

// The first message for each field of the catalogue forms.
export function catalogueFieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: CatalogueErrors = {};
  for (const { path, message } of error.issues) {
    const [field] = path;
    if (
      typeof field === "string" &&
      (errorFields as readonly string[]).includes(field)
    ) {
      errors[field as keyof CatalogueErrors] ??= message;
    }
  }
  return errors;
}
