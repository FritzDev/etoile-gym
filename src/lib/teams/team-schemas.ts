// Shared by the team screens in the browser and their Server Actions.
// docs/DECISIONS.md, 034: a team name has one spelling, is never blank, holds
// at most 100 characters, and is unique ignoring case and accents.
import { z } from "zod";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";

export const teamNameSchema = z
  .string({ error: "Saisissez le nom de l’équipe." })
  .transform(normalizeCostumeText)
  .pipe(
    z.string().min(1, { error: "Saisissez le nom de l’équipe." }).max(100, {
      error: "Le nom de l’équipe doit contenir au plus 100 caractères.",
    }),
  );

export const teamSchema = z.object({ name: teamNameSchema });

export const teamIdSchema = z.uuid();

export const teamTargetSchema = z.object({ teamId: teamIdSchema });

export const teamUpdateSchema = z.object({
  teamId: teamIdSchema,
  name: teamNameSchema,
});

// Linking and unlinking an account from a team (docs/DECISIONS.md, 047 and
// 049). The version is the team's own, as the detail screen loaded it: a change
// made in between refuses the request rather than overwriting it.
const accountIdSchema = z.uuid();

export const teamAccountSchema = z.object({
  teamId: teamIdSchema,
  userId: accountIdSchema,
  version: z.iso.datetime(),
});

export type TeamErrors = {
  name?: string;
};

// The first message for each field of the team forms.
export function teamFieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: TeamErrors = {};
  for (const { path, message } of error.issues) {
    if (path[0] === "name") {
      errors.name ??= message;
    }
  }
  return errors;
}
