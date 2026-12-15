// Shared by the category screens in the browser and their Server Actions.
// docs/DECISIONS.md, 067: a category name has one spelling, is never blank,
// holds at most 50 characters, and is unique ignoring case and accents. The
// symbol is one emoji. A form sends the stable id of a category row, never its
// name.
import { z } from "zod";
import {
  largestCategoryNameLength,
  largestCategorySymbolLength,
} from "@/lib/catalogue/categories";
import { normalizeNameText } from "@/lib/core/name-text";

const categoryNameSchema = z
  .string({ error: "Saisissez le nom de la catégorie." })
  .transform(normalizeNameText)
  .pipe(
    z
      .string()
      .min(1, { error: "Saisissez le nom de la catégorie." })
      .max(largestCategoryNameLength, {
        error: "Le nom de la catégorie doit contenir au plus 50 caractères.",
      }),
  );

// One emoji: a flag pair, a keycap (1️⃣, #️⃣), a tag-sequence flag such as the
// England one, or a pictograph with its variation selector or skin tone,
// possibly joined to others by a ZWJ sequence (a family, a kiss). Anything with
// two separate emoji, a plain word or a blank is refused.
const emojiPattern =
  /^(?:\p{RI}\p{RI}|[0-9#*]\uFE0F?\u20E3|\u{1F3F4}(?:[\u{E0020}-\u{E007E}])+\u{E007F}|\p{Extended_Pictographic}(?:[\u{FE0E}\u{FE0F}]|[\u{1F3FB}-\u{1F3FF}])?(?:\u{200D}\p{Extended_Pictographic}(?:[\u{FE0E}\u{FE0F}]|[\u{1F3FB}-\u{1F3FF}])?)*)$/u;

const categorySymbolSchema = z
  .string({ error: "Choisissez un symbole (un emoji)." })
  // The database check demands the composed form, so compose it here the way
  // the name rules do, and an admin never sees the database's refusal.
  .transform((value) => value.trim().normalize("NFC"))
  .pipe(
    z
      .string()
      .min(1, { error: "Choisissez un symbole (un emoji)." })
      .max(largestCategorySymbolLength, {
        error: "Le symbole doit contenir au plus un emoji.",
      })
      .regex(emojiPattern, {
        error: "Le symbole doit être un seul emoji.",
      }),
  );

export const categorySchema = z.object({
  name: categoryNameSchema,
  symbol: categorySymbolSchema,
});

// What names a category: its id, as the address carries it. The actions' input
// wraps it in an object ({ categoryId }); a page receives the bare string.
export const categoryIdSchema = z.uuid();
export const categoryTargetSchema = z.object({
  categoryId: categoryIdSchema,
});

export const categoryUpdateSchema = categorySchema.extend({
  categoryId: categoryIdSchema,
});

// Which way a category moves in the list, and among which rows: the state
// filter of the list the admin sees. The default is the list's own default
// (active rows), so a call that names no state never swaps with a hidden row.
export const categoryMoveSchema = z.object({
  categoryId: categoryIdSchema,
  direction: z.enum(["up", "down"]),
  state: z.enum(["all", "active", "deactivated"]).default("active"),
});

export type CategoryErrors = {
  name?: string;
  symbol?: string;
};

const errorFields = ["name", "symbol"] as const;

// The first message for each field of the category forms.
export function categoryFieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: CategoryErrors = {};
  for (const { path, message } of error.issues) {
    const [field] = path;
    if (
      typeof field === "string" &&
      (errorFields as readonly string[]).includes(field)
    ) {
      errors[field as keyof CategoryErrors] ??= message;
    }
  }
  return errors;
}
