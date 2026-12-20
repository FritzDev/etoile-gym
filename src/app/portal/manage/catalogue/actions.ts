"use server";

// Managing the catalogue. Each action is a public endpoint: it checks for an
// admin before it looks at its input (docs/DECISIONS.md, 024). Every export of
// this file is an action anyone can call, so only actions are exported.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import type {
  CreateModelResult,
  CreateVariantResult,
  ModelArchiveResult,
  StockByColourResult,
  UpdateModelResult,
  UpdateVariantResult,
  VariantArchiveResult,
} from "@/lib/catalogue/action-results";
import * as catalogue from "@/lib/catalogue/catalogue";
import {
  articleModelSchema,
  articleModelTargetSchema,
  articleModelUpdateSchema,
  catalogueFieldErrors,
  newVariantSchema,
  stockByColourSchema,
  variantTargetSchema,
  variantUpdateSchema,
} from "@/lib/catalogue/catalogue-schemas";
import { refusalMessage } from "@/lib/catalogue/messages";
import { setStockByColour } from "@/lib/catalogue/stock-by-colour";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";

export type {
  CreateModelResult,
  CreateVariantResult,
  ModelArchiveResult,
  Refusal,
  StockByColourResult,
  UpdateModelResult,
  UpdateVariantResult,
  VariantArchiveResult,
} from "@/lib/catalogue/action-results";

export async function createModel(input: unknown): Promise<CreateModelResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = articleModelSchema.safeParse(input);
  if (!parsed.success) {
    const errors = catalogueFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Article creation failed", async () => {
    const result = await catalogue.addModel(db, parsed.data);
    if (result.status === "category-unavailable") {
      // The form offers a category the database no longer does: reload it.
      refresh();
      return {
        status: "invalid-fields" as const,
        errors: { category: refusalMessage("category-unavailable") },
      };
    }
    if (result.status === "color-unavailable") {
      // The form offers a colour the database no longer does: reload it.
      refresh();
      return {
        status: "invalid-fields" as const,
        errors: { colors: refusalMessage("color-unavailable") },
      };
    }
    refresh();
    return result;
  });
}

export async function updateModel(input: unknown): Promise<UpdateModelResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = articleModelUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const errors = catalogueFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Article update failed", async () => {
    const result = await catalogue.editModel(db, parsed.data);
    if (result.status === "category-unavailable") {
      // The form offers a category the database no longer does: reload it.
      refresh();
      return {
        status: "invalid-fields" as const,
        errors: { category: refusalMessage("category-unavailable") },
      };
    }
    if (result.status === "color-unavailable") {
      // The form offers a colour the database no longer does: reload it.
      refresh();
      return {
        status: "invalid-fields" as const,
        errors: { colors: refusalMessage("color-unavailable") },
      };
    }
    // The screen was out of date either way: send it the row as it is now.
    refresh();
    return result;
  });
}

export async function archiveModel(
  input: unknown,
): Promise<ModelArchiveResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeModelArchive(input, true);
}

export async function restoreModel(
  input: unknown,
): Promise<ModelArchiveResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeModelArchive(input, false);
}

async function changeModelArchive(
  input: unknown,
  archived: boolean,
): Promise<ModelArchiveResult> {
  const parsed = articleModelTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt(
    archived ? "Article archiving failed" : "Article restoration failed",
    async () => {
      const result = await catalogue.setModelArchived(db, {
        articleModelId: parsed.data.articleModelId,
        archived,
      });
      refresh();
      return result;
    },
  );
}

// Counts the article's stock per colour, or no longer. The quantities come from
// the admin, one per size and colour: nothing is converted from what is stored.
export async function changeStockByColour(
  input: unknown,
): Promise<StockByColourResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = stockByColourSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Stock by colour change failed", async () => {
    const result = await setStockByColour(db, parsed.data);
    // The screen was out of date in every refusal but a failure: send it the
    // article as it is now.
    refresh();
    return result;
  });
}

export async function createVariant(
  input: unknown,
): Promise<CreateVariantResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = newVariantSchema.safeParse(input);
  if (!parsed.success) {
    const errors = catalogueFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Variant creation failed", async () => {
    const result = await catalogue.addVariant(db, parsed.data);
    if (result.status === "created") {
      refresh();
    }
    return result;
  });
}

export async function updateVariant(
  input: unknown,
): Promise<UpdateVariantResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = variantUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const errors = catalogueFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Variant update failed", async () => {
    const result = await catalogue.updateVariant(db, parsed.data);
    if (result.status === "updated") {
      refresh();
    }
    return result;
  });
}

export async function archiveVariant(
  input: unknown,
): Promise<VariantArchiveResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeVariantArchive(input, true);
}

export async function restoreVariant(
  input: unknown,
): Promise<VariantArchiveResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeVariantArchive(input, false);
}

async function changeVariantArchive(
  input: unknown,
  archived: boolean,
): Promise<VariantArchiveResult> {
  const parsed = variantTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt(
    archived ? "Variant archiving failed" : "Variant restoration failed",
    async () => {
      const result = await catalogue.setVariantArchived(db, {
        variantId: parsed.data.variantId,
        archived,
      });
      refresh();
      return result;
    },
  );
}
