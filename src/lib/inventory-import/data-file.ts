// The data file of the inventory import: written by the extraction, corrected by
// hand, validated before anything is loaded (docs/DECISIONS.md, 015 and 071).
// Also loaded by scripts run with Node.
import { z } from "zod";
import type { SizeType } from "@/generated/prisma/enums";
import { sizeValueLabel, sizeValues } from "@/lib/catalogue/sizes";
import { normalizeNameText } from "@/lib/core/name-text";

export type Size = { sizeType: SizeType; sizeValue: string };

// A size is written in the file as the screens show it (« 7 ans », « TU
// enfant »), so a person can correct it without knowing the stored values.
const sizesByLabel = new Map<string, Size>(
  (Object.keys(sizeValues) as SizeType[]).flatMap((sizeType) =>
    sizeValues[sizeType].map((sizeValue) => [
      sizeValueLabel(sizeType, sizeValue),
      { sizeType, sizeValue },
    ]),
  ),
);

export function sizeFromLabel(label: string) {
  return sizesByLabel.get(normalizeNameText(label));
}

const text = z.string().transform(normalizeNameText).pipe(z.string().min(1));

const variantSchema = z.object({
  // Null when the PDF's size fits no list: it must be filled in by hand.
  size: z.string().nullable(),
  // Null when the PDF gives no count: it must be filled in by hand.
  quantity: z.number().int().min(0).max(100_000).nullable(),
});

const modelSchema = z.object({
  // Written once by the extraction. A second load recognises the costume by it.
  id: z.uuid(),
  source: z.string(),
  name: text.pipe(z.string().max(100)),
  category: text,
  colours: z.array(text),
  photo: z
    .string()
    .regex(/^[\w-]+\.jpg$/)
    .nullable(),
  // A reason here leaves the costume out of the app.
  skip: text.optional(),
  review: z.array(z.string()).default([]),
  variants: z.array(variantSchema),
});

export const dataFileSchema = z.object({
  newColours: z.array(
    z.object({
      name: text.pipe(z.string().max(50)),
      hex: z.string().regex(/^#[0-9a-f]{6}$/),
    }),
  ),
  leftOut: z.array(z.object({ source: z.string(), reason: z.string() })),
  models: z.array(modelSchema),
});

export type DataFile = z.input<typeof dataFileSchema>;
export type DataModel = DataFile["models"][number];
export type ValidData = z.output<typeof dataFileSchema>;

export type ValidationResult =
  | { status: "ok"; data: ValidData }
  | { status: "invalid"; errors: string[] };

// Every problem at once, each naming the costume it is about, so one pass over
// the file can fix them all.
export function validateDataFile(input: unknown): ValidationResult {
  const parsed = dataFileSchema.safeParse(input);
  if (!parsed.success) {
    const models = (input as { models?: { source?: string }[] } | null)?.models;
    return {
      status: "invalid",
      errors: parsed.error.issues.map(({ path, message }) => {
        const source =
          path[0] === "models" && typeof path[1] === "number"
            ? models?.[path[1]]?.source
            : undefined;
        return `${source ?? "file"}: ${path.join(".")}: ${message}`;
      }),
    };
  }

  const errors: string[] = [];
  const ids = new Set<string>();
  for (const model of parsed.data.models) {
    const where = `${model.source} « ${model.name} »`;
    if (ids.has(model.id)) {
      errors.push(`${where}: the id is used twice.`);
    }
    ids.add(model.id);
    if (model.skip !== undefined) {
      continue;
    }
    if (model.variants.length === 0) {
      errors.push(`${where}: no size. Add one, or set "skip" with the reason.`);
    }
    const sizes = new Set<string>();
    for (const { size, quantity } of model.variants) {
      const value = size === null ? undefined : sizeFromLabel(size);
      if (!value) {
        errors.push(`${where}: size ${JSON.stringify(size)} is in no list.`);
      } else if (sizes.has(`${value.sizeValue}`)) {
        errors.push(`${where}: size ${size} appears twice.`);
      } else {
        sizes.add(value.sizeValue);
      }
      if (quantity === null) {
        errors.push(
          `${where}: the quantity of ${size ?? "a size"} is missing.`,
        );
      }
    }
  }
  return errors.length > 0
    ? { status: "invalid", errors }
    : { status: "ok", data: parsed.data };
}
