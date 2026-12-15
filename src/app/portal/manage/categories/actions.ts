"use server";

// Managing the categories (« Catégories »). Each action is a public endpoint:
// it checks for an admin before it looks at its input (docs/DECISIONS.md, 024
// and 067). Every export of this file is an action anyone can call, so only
// actions are exported.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import * as categories from "@/lib/catalogue/category-list";
import {
  type CategoryErrors,
  categoryFieldErrors,
  categoryMoveSchema,
  categorySchema,
  categoryTargetSchema,
  categoryUpdateSchema,
} from "@/lib/catalogue/category-schemas";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";

export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type CreateCategoryResult =
  | Refusal
  | { status: "invalid-fields"; errors: CategoryErrors }
  | { status: "created"; categoryId: string }
  | { status: "name-taken"; deactivated: boolean; categoryId: string };

export type UpdateCategoryResult =
  | Refusal
  | { status: "invalid-fields"; errors: CategoryErrors }
  | { status: "updated" | "not-found" }
  | { status: "name-taken"; deactivated: boolean; categoryId: string };

export type CategoryStateResult =
  | Refusal
  | { status: "deactivated" | "reactivated" }
  | { status: "not-found" | "already-deactivated" | "not-deactivated" };

export type CategoryMoveResult =
  | Refusal
  | { status: "moved" }
  | { status: "not-found" | "first-category" | "last-category" };

export async function createCategory(
  input: unknown,
): Promise<CreateCategoryResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) {
    // An input that is not even an object has no field to name: the form
    // would show a blank refusal, so say the request itself was invalid.
    const errors = categoryFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Category creation failed", async () => {
    const result = await categories.createCategory(db, parsed.data);
    if (result.status === "created") {
      refresh();
    }
    return result;
  });
}

export async function updateCategory(
  input: unknown,
): Promise<UpdateCategoryResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = categoryUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const errors = categoryFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Category update failed", async () => {
    const result = await categories.updateCategory(db, parsed.data);
    // The screen may have been out of date: send it the row as it is now.
    refresh();
    return result;
  });
}

export async function deactivateCategory(
  input: unknown,
): Promise<CategoryStateResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeCategoryState(input, true);
}

export async function reactivateCategory(
  input: unknown,
): Promise<CategoryStateResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeCategoryState(input, false);
}

async function changeCategoryState(
  input: unknown,
  deactivated: boolean,
): Promise<CategoryStateResult> {
  const parsed = categoryTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt(
    deactivated
      ? "Category deactivation failed"
      : "Category reactivation failed",
    async () => {
      const result = await categories.setCategoryDeactivated(db, {
        categoryId: parsed.data.categoryId,
        deactivated,
      });
      refresh();
      return result;
    },
  );
}

export async function moveCategory(
  input: unknown,
): Promise<CategoryMoveResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = categoryMoveSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Category move failed", async () => {
    const result = await categories.moveCategory(db, {
      categoryId: parsed.data.categoryId,
      direction: parsed.data.direction,
      state: parsed.data.state,
    });
    refresh();
    return result;
  });
}
