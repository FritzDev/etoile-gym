// Shared by the booking window form in the browser and its Server Action. The
// times are typed and shown in Paris time (docs/DECISIONS.md, 011).
import { z } from "zod";
import { parseParisDateTime } from "@/lib/core/dates";

function parisDateTime(required: string) {
  return z
    .string({ error: required })
    .trim()
    .min(1, { error: required })
    .refine((value) => parseParisDateTime(value) !== null, {
      error:
        "Cette date et cette heure n’existent pas à Paris. Vérifiez le changement d’heure.",
    });
}

export const bookingWindowSchema = z
  .object({
    opensAt: parisDateTime("Saisissez la date et l’heure d’ouverture."),
    closesAt: parisDateTime("Saisissez la date et l’heure de fermeture."),
  })
  .refine(
    (value) => {
      const opensAt = parseParisDateTime(value.opensAt);
      const closesAt = parseParisDateTime(value.closesAt);
      return opensAt === null || closesAt === null || closesAt > opensAt;
    },
    {
      path: ["closesAt"],
      error: "La fermeture doit être après l’ouverture.",
    },
  );

export type BookingWindowErrors = {
  opensAt?: string;
  closesAt?: string;
};

const errorFields = ["opensAt", "closesAt"] as const;

// The first message for each field of the booking window form.
export function bookingWindowFieldErrors(error: {
  issues: { path: PropertyKey[]; message: string }[];
}) {
  const errors: BookingWindowErrors = {};
  for (const { path, message } of error.issues) {
    const [field] = path;
    if (
      typeof field === "string" &&
      (errorFields as readonly string[]).includes(field)
    ) {
      errors[field as keyof BookingWindowErrors] ??= message;
    }
  }
  return errors;
}
