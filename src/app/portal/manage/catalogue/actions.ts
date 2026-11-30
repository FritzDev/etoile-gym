"use server";

// Managing the catalogue. Each action is a public endpoint: it checks for an
// admin before it looks at its input (docs/DECISIONS.md, 024).
import { refresh } from "next/cache";
import * as catalogue from "@/lib/catalogue";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  costumeModelSchema,
  costumeModelTargetSchema,
  costumeModelUpdateSchema,
  newVariantSchema,
  variantTargetSchema,
  variantUpdateSchema,
} from "@/lib/catalogue-schemas";
import { db } from "@/lib/db";
import { logError } from "@/lib/log";
import { checkAccess } from "@/lib/session";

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
      status: "label-taken";
      archived: boolean;
      variantId: string | null;
      label: string;
    }
  | { status: "model-not-found" };

export type UpdateVariantResult =
  | Refusal
  | { status: "invalid-fields"; errors: CatalogueErrors }
  | { status: "updated" | "not-found" }
  | { status: "not-enough-available"; outQty: number }
  | {
      status: "label-taken";
      archived: boolean;
      variantId: string | null;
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
    return {
      status: "invalid-fields",
      errors: catalogueFieldErrors(parsed.error),
    };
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
    if (result.status === "updated") {
      refresh();
    } else {
      refreshAfterRefusal(result.status);
    }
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
  const parsed = costumeModelTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Costume archiving failed", async () => {
    const result = await catalogue.setModelArchived(db, {
      costumeModelId: parsed.data.costumeModelId,
      archived: true,
    });
    if (result.status === "archived" || result.status === "restored") {
      refresh();
    } else {
      refreshAfterRefusal(result.status);
    }
    return result;
  });
}

export async function restoreModel(
  input: unknown,
): Promise<ModelArchiveResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = costumeModelTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Costume restoration failed", async () => {
    const result = await catalogue.setModelArchived(db, {
      costumeModelId: parsed.data.costumeModelId,
      archived: false,
    });
    if (result.status === "archived" || result.status === "restored") {
      refresh();
    } else {
      refreshAfterRefusal(result.status);
    }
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
    return {
      status: "invalid-fields",
      errors: catalogueFieldErrors(parsed.error),
    };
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
  const parsed = variantTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Variant archiving failed", async () => {
    const result = await catalogue.setVariantArchived(db, {
      variantId: parsed.data.variantId,
      archived: true,
    });
    if (result.status === "archived" || result.status === "restored") {
      refresh();
    } else {
      refreshAfterRefusal(result.status);
    }
    return result;
  });
}

export async function restoreVariant(
  input: unknown,
): Promise<VariantArchiveResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = variantTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Variant restoration failed", async () => {
    const result = await catalogue.setVariantArchived(db, {
      variantId: parsed.data.variantId,
      archived: false,
    });
    if (result.status === "archived" || result.status === "restored") {
      refresh();
    } else {
      refreshAfterRefusal(result.status);
    }
    return result;
  });
}

// Not exported: every export of this file is an action anyone can call.

// The screen was out of date: send it the row as it is now. Not after
// "forbidden", where the page itself would now refuse the admin.
function refreshAfterRefusal(status: string) {
  if (status !== "forbidden") {
    refresh();
  }
}

async function attempt<T>(
  context: string,
  work: () => Promise<T>,
): Promise<T | { status: "failed" }> {
  try {
    return await work();
  } catch (error) {
    logError(context, error);
    return { status: "failed" };
  }
}
