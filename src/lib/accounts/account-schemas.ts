// Shared by the account forms in the browser and their Server Actions.
import { z } from "zod";
import { emailSchema, nameSchema } from "@/lib/auth/auth-schemas";

export const roleSchema = z.enum(["ADMIN", "COACH"], {
  error: "Choisissez un rôle.",
});

// The teams a coach books for. An admin has none: the form hides the field and
// the rule below refuses a hand-made request that sends one.
export const teamIdsSchema = z
  .array(z.uuid({ error: "Choisissez une équipe." }), {
    error: "Choisissez une équipe.",
  })
  .max(100, { error: "Un compte ne peut pas avoir plus de 100 équipes." })
  .refine((teamIds) => new Set(teamIds).size === teamIds.length, {
    error: "Chaque équipe ne peut être choisie qu’une fois.",
  });

const accountBase = z.object({
  name: nameSchema,
  email: emailSchema,
  role: roleSchema,
});

function withTeamRule<
  T extends z.ZodType<{ role: string; teamIds?: string[] }>,
>(schema: T) {
  return schema.superRefine((value, context) => {
    if (value.role === "ADMIN" && (value.teamIds?.length ?? 0) > 0) {
      context.addIssue({
        code: "custom",
        path: ["teamIds"],
        message: "Un gestionnaire n’a pas d’équipe.",
      });
    }
  });
}

export const accountSchema = withTeamRule(
  accountBase.extend({ teamIds: teamIdsSchema.default([]) }),
);

export const accountIdSchema = z.uuid();

export const accountTargetSchema = z.object({ userId: accountIdSchema });

export const accountUpdateSchema = withTeamRule(
  accountBase.extend({
    userId: accountIdSchema,
    // When the account was last changed, as the edit form was loaded: a form
    // opened earlier must not overwrite a newer change.
    version: z.iso.datetime(),
    // No default: an update that leaves teamIds out keeps the coach's teams as
    // they are, and a stale client cannot wipe them by omitting the field.
    teamIds: teamIdsSchema.optional(),
  }),
);

export type AccountErrors = {
  name?: string;
  email?: string;
  role?: string;
  teamIds?: string;
};

// The first message for each field of the account forms.
export function accountFieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: AccountErrors = {};
  for (const { path, message } of error.issues) {
    const [field] = path;
    if (
      field === "name" ||
      field === "email" ||
      field === "role" ||
      field === "teamIds"
    ) {
      errors[field] ??= message;
    }
  }
  return errors;
}
