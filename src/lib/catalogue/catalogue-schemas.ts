// Shared by the catalogue forms in the browser and their Server Actions. The
// text rules follow docs/DECISIONS.md, 028: one spelling, no invisibles, no
// blank name or label.
import { z } from "zod";
import type { Color } from "@/generated/prisma/enums";
import { colors, sortColors } from "@/lib/catalogue/colors";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";

export const categorySchema = z.enum(["BOTTOM", "TOP", "DRESS_JUMPSUIT"], {
  error: "Choisissez une catégorie.",
});

export const colorSchema = z.enum(colors, {
  error: "Choisissez une couleur de la liste.",
});

export const sizeTypeSchema = z.enum(
  ["AGE", "LETTER", "NUMBER", "ONE_SIZE", "CUSTOM", "COLOR"],
  { error: "Choisissez un type de taille." },
);

function costumeText(max: number, required: string, tooLong: string) {
  return z
    .string({ error: required })
    .transform(normalizeCostumeText)
    .pipe(z.string().min(1, { error: required }).max(max, { error: tooLong }));
}

export const costumeModelNameSchema = costumeText(
  100,
  "Saisissez un nom.",
  "Le nom doit contenir au plus 100 caractères.",
);

export const variantLabelSchema = costumeText(
  50,
  "Saisissez une taille.",
  "La taille doit contenir au plus 50 caractères.",
);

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

export const costumeModelSchema = z.object({
  name: costumeModelNameSchema,
  category: categorySchema,
});

export const costumeModelIdSchema = z.uuid();
export const variantIdSchema = z.uuid();

export const costumeModelTargetSchema = z.object({
  costumeModelId: costumeModelIdSchema,
});

export const costumeModelUpdateSchema = costumeModelSchema.extend({
  costumeModelId: costumeModelIdSchema,
});

export const variantDetailsSchema = z.object({
  label: variantLabelSchema,
  sizeType: sizeTypeSchema,
  sortOrder: sortOrderSchema,
  totalQty: quantitySchema,
});

// A form sends one value per checked colour. Duplicates are dropped and the
// list's order is kept, so a crafted request stores each colour once.
const colorListSchema = z
  .array(colorSchema, { error: "Choisissez une couleur de la liste." })
  .transform(sortColors);

export const variantTargetSchema = z.object({ variantId: variantIdSchema });

// The database cannot compare a variant with the rows of another table, so the
// code refuses a colour variant that names no colour. A form that names no type
// gets its own message from `sizeTypeSchema` instead.
function colourNeeded(
  data: { sizeType: string; colors: Color[] },
  context: z.RefinementCtx,
) {
  if (data.sizeType === "COLOR" && data.colors.length === 0) {
    context.addIssue({
      code: "custom",
      path: ["colors"],
      message: "Choisissez au moins une couleur.",
    });
  }
}

export const newVariantSchema = variantDetailsSchema
  .extend({
    costumeModelId: costumeModelIdSchema,
    // The creation form may send no colour at all.
    colors: colorListSchema.optional().transform((values) => values ?? []),
  })
  .superRefine(colourNeeded);

export const variantUpdateSchema = variantDetailsSchema
  .extend({
    variantId: variantIdSchema,
    // The total the form showed when it was loaded. Only the difference is
    // written, so a reservation made since then keeps its effect on stock.
    previousTotal: quantitySchema,
    // An update replaces the variant's colours, so it must state them: a
    // request without this field (`undefined`) is refused instead of deleting
    // every stored colour. An empty array is a variant with no colour.
    colors: colorListSchema,
  })
  .superRefine(colourNeeded);

export type CatalogueErrors = {
  name?: string;
  label?: string;
  category?: string;
  sizeType?: string;
  colors?: string;
  sortOrder?: string;
  totalQty?: string;
  previousTotal?: string;
};

const errorFields = [
  "name",
  "label",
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
