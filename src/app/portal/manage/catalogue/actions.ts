"use server";

// Managing the catalogue. Each action is a public endpoint: it checks for an
// admin before it looks at its input (docs/DECISIONS.md, 024). Every export of
// this file is an action anyone can call, so only actions are exported.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import * as catalogue from "@/lib/catalogue/catalogue";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  costumeModelSchema,
  costumeModelTargetSchema,
  costumeModelUpdateSchema,
  newVariantSchema,
  variantTargetSchema,
  variantUpdateSchema,
} from "@/lib/catalogue/catalogue-schemas";
import { refusalMessage } from "@/lib/catalogue/messages";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";

export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type CreateModelResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | { status: "created"; costumeModelId: string };

export type UpdateModelResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | { status: "updated" | "not-found" };

export type ModelArchiveResult =
  | Refusal
  | { status: "not-found" }
  | { status: "archived" | "restored" | "already-archived" | "already-active" };

export type CreateVariantResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | {
      status: "created";
      variantId: string;
    }
  | {
      status: "size-taken";
      archived: boolean;
      variantId: string | null;
      label: string;
    }
  | {
      status: "colors-taken";
      archived: boolean;
      variantId: string;
      label: string;
    }
  | { status: "model-not-found" }
  | { status: "model-archived" };

export type UpdateVariantResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | { status: "updated" | "not-found" }
  | { status: "not-enough-available"; outQty: number }
  | {
      status: "size-taken";
      archived: boolean;
      variantId: string | null;
      label: string;
    }
  | {
      status: "colors-taken";
      archived: boolean;
      variantId: string;
      label: string;
    };

export type VariantArchiveResult =
  | Refusal
  | { status: "not-found" }
  | { status: "archived" | "restored" | "already-archived" | "already-active" };

export async function createModel(input: unknown): Promise<CreateModelResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = costumeModelSchema.safeParse(input);
  if (!parsed.success) {
    const errors = catalogueFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Costume creation failed", async () => {
    const result = await catalogue.addModel(db, parsed.data);
    refresh();
    return result;
  });
}

export async function updateModel(input: unknown): Promise<UpdateModelResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = costumeModelUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const errors = catalogueFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Costume update failed", async () => {
    const result = await catalogue.editModel(db, parsed.data);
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
  const parsed = costumeModelTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt(
    archived ? "Costume archiving failed" : "Costume restoration failed",
    async () => {
      const result = await catalogue.setModelArchived(db, {
        costumeModelId: parsed.data.costumeModelId,
        archived,
      });
      refresh();
      return result;
    },
  );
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
    if (result.status === "color-unavailable") {
      return {
        status: "invalid-fields" as const,
        errors: { colors: refusalMessage("color-unavailable") },
      };
    }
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
    if (result.status === "color-unavailable") {
      return {
        status: "invalid-fields" as const,
        errors: { colors: refusalMessage("color-unavailable") },
      };
    }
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
