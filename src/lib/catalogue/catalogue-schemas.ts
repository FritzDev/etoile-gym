// Shared by the catalogue forms in the browser and their Server Actions. The
// text rules follow docs/DECISIONS.md, 028: one spelling and no invisibles for
// a name. A size is a value of the fixed list of its type (decision 035).
import { z } from "zod";
import type { SizeType } from "@/generated/prisma/enums";
import { largestColourCount } from "@/lib/catalogue/colors";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";
import { isSizeValue } from "@/lib/catalogue/sizes";

export const categorySchema = z.enum(["BOTTOM", "TOP", "DRESS_JUMPSUIT"], {
  error: "Choisissez une catégorie.",
});

// A form sends the stable id of a colour row, never its name.
export const colorSchema = z.uuid({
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

// The chosen value of the fixed list of the variant's type. A COLOR variant
// sends none, which becomes null: the size filter leaves it out.
export const variantSizeValueSchema = z
  .string({ error: "Choisissez une taille." })
  .nullish()
  .transform((value) => {
    const trimmed = value?.trim() ?? "";
    return trimmed === "" ? null : trimmed;
  });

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
  sizeValue: variantSizeValueSchema,
  sizeType: sizeTypeSchema,
  sortOrder: sortOrderSchema,
  totalQty: quantitySchema,
});

// A form sends one colour id per checked colour. Duplicates are dropped, so a
// crafted request stores each colour once; the screens sort by the list's
// order when they read the rows back.
const colorListSchema = z
  .array(colorSchema, { error: "Choisissez une couleur de la liste." })
  .max(largestColourCount, {
    error: `Une taille ne peut pas porter plus de ${largestColourCount} couleurs.`,
  })
  .transform((values) => [...new Set(values)]);

export const variantTargetSchema = z.object({ variantId: variantIdSchema });

// The database cannot compare a variant with the rows of another table, so the
// code refuses a colour variant that names no colour. A colour variant has no
// size value, and every other type needs one from its own list.
function variantNeeded(
  data: { sizeType: SizeType; sizeValue: string | null; colors: string[] },
  context: z.RefinementCtx,
) {
  if (data.sizeType === "COLOR") {
    if (data.sizeValue !== null) {
      context.addIssue({
        code: "custom",
        path: ["sizeValue"],
        message: "Une taille de type couleur n’a pas de valeur.",
      });
    }
    if (data.colors.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["colors"],
        message: "Choisissez au moins une couleur.",
      });
    }
    return;
  }
  if (data.sizeValue === null) {
    context.addIssue({
      code: "custom",
      path: ["sizeValue"],
      message: "Choisissez une taille.",
    });
  } else if (!isSizeValue(data.sizeType, data.sizeValue)) {
    context.addIssue({
      code: "custom",
      path: ["sizeValue"],
      message: "Choisissez une taille de la liste de ce type.",
    });
  }
}

export const newVariantSchema = variantDetailsSchema
  .extend({
    costumeModelId: costumeModelIdSchema,
    // The creation form may send no colour at all.
    colors: colorListSchema.optional().transform((values) => values ?? []),
  })
  .superRefine(variantNeeded);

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
