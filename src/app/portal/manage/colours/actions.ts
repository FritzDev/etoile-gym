"use server";

// Managing the colours (« Couleurs »). Each action is a public endpoint: it
// checks for an admin before it looks at its input (docs/DECISIONS.md, 024 and
// 036). Every export of this file is an action anyone can call, so only actions
// are exported.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import * as colours from "@/lib/catalogue/colour-list";
import {
  type ColourErrors,
  colourFieldErrors,
  colourSchema,
  colourTargetSchema,
  colourUpdateSchema,
} from "@/lib/catalogue/colour-schemas";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";

export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type CreateColourResult =
  | Refusal
  | { status: "invalid-fields"; errors: ColourErrors }
  | { status: "created"; colourId: string }
  | { status: "name-taken"; deactivated: boolean; colourId: string };

export type UpdateColourResult =
  | Refusal
  | { status: "invalid-fields"; errors: ColourErrors }
  | { status: "updated" | "not-found" }
  | { status: "name-taken"; deactivated: boolean; colourId: string };

export type ColourStateResult =
  | Refusal
  | { status: "deactivated" | "reactivated" }
  | { status: "not-found" | "already-deactivated" | "not-deactivated" };

export async function createColour(
  input: unknown,
): Promise<CreateColourResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = colourSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "invalid-fields",
      errors: colourFieldErrors(parsed.error),
    };
  }

  return attempt("Colour creation failed", async () => {
    const result = await colours.createColour(db, parsed.data);
    if (result.status === "created") {
      refresh();
    }
    return result;
  });
}

export async function updateColour(
  input: unknown,
): Promise<UpdateColourResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = colourUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const errors = colourFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  return attempt("Colour update failed", async () => {
    const result = await colours.updateColour(db, parsed.data);
    // The screen may have been out of date: send it the row as it is now.
    refresh();
    return result;
  });
}

export async function deactivateColour(
  input: unknown,
): Promise<ColourStateResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeColourState(input, true);
}

export async function reactivateColour(
  input: unknown,
): Promise<ColourStateResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeColourState(input, false);
}

async function changeColourState(
  input: unknown,
  deactivated: boolean,
): Promise<ColourStateResult> {
  const parsed = colourTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt(
    deactivated ? "Colour deactivation failed" : "Colour reactivation failed",
    async () => {
      const result = await colours.setColourDeactivated(db, {
        colourId: parsed.data.colourId,
        deactivated,
      });
      refresh();
      return result;
    },
  );
}
