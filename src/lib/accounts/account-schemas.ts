// Shared by the account forms in the browser and their Server Actions.
import { z } from "zod";
import { emailSchema, nameSchema } from "@/lib/auth/auth-schemas";

export const roleSchema = z.enum(["ADMIN", "COACH"], {
  error: "Choisissez un rôle.",
});

const accountBase = z.object({
  name: nameSchema,
  email: emailSchema,
  role: roleSchema,
});

// An account form does not choose teams: they are linked from the team side
// (docs/DECISIONS.md, 047).
export const accountSchema = accountBase;

export const accountIdSchema = z.uuid();

export const accountTargetSchema = z.object({ userId: accountIdSchema });

export const accountUpdateSchema = accountBase.extend({
  userId: accountIdSchema,
  // When the account was last changed, as the edit form was loaded: a form
  // opened earlier must not overwrite a newer change.
  version: z.iso.datetime(),
});

export type AccountErrors = {
  name?: string;
  email?: string;
  role?: string;
};

// The first message for each field of the account forms.
export function accountFieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: AccountErrors = {};
  for (const { path, message } of error.issues) {
    const [field] = path;
    if (field === "name" || field === "email" || field === "role") {
      errors[field] ??= message;
    }
  }
  return errors;
}
