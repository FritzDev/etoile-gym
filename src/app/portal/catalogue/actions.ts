"use server";

import { z } from "zod";
import { checkAccess } from "@/lib/auth/session";
import {
  type CatalogueFilters,
  type CatalogueListItem,
  countCatalogueModels,
  maxFilterValues,
  readCataloguePage,
} from "@/lib/catalogue/catalogue-browse";
import { categorySchema, colorSchema } from "@/lib/catalogue/catalogue-schemas";
import { db } from "@/lib/core/db";
import { decodePageCursor } from "@/lib/core/pagination";

// What the screen asks for when its sentinel nears the bottom: the page after
// the cursor it holds. The filters are validated again here, because the
// browser sends them: this reads the same catalogue a page does, never more.
const filtersSchema = z.object({
  search: z.string().max(100),
  category: categorySchema.nullable(),
  sizes: z.array(z.string().max(10)).max(maxFilterValues),
  colors: z.array(colorSchema).max(maxFilterValues),
});

const inputSchema = z.object({
  cursor: z.string().min(1).max(2048),
  filters: filtersSchema,
});

const countInputSchema = z.object({ filters: filtersSchema });

export type CatalogueCountResult =
  | { status: "ok"; count: number }
  | { status: "refused" }
  | { status: "invalid" };

export type CataloguePageResult =
  | {
      status: "ok";
      items: CatalogueListItem[];
      nextCursor: string | null;
    }
  | { status: "refused" }
  | { status: "invalid" };

export async function loadCataloguePage(
  input: unknown,
): Promise<CataloguePageResult> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const cursor = decodePageCursor(parsed.data.cursor, 1, ["string"]);
  if (cursor === null) {
    return { status: "invalid" };
  }
  const page = await readCataloguePage(db, parsed.data.filters, cursor);
  return { status: "ok", ...page };
}

// The number the filter sheet shows on its apply button. It reads the same
// catalogue, at request time, and counts every match rather than the page.
export async function countCatalogueResults(
  input: unknown,
): Promise<CatalogueCountResult> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: "refused" };
  }
  const parsed = countInputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }
  const filters: CatalogueFilters = parsed.data.filters;
  return { status: "ok", count: await countCatalogueModels(db, filters) };
}
