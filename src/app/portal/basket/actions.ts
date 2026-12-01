"use server";

// Confirming a basket (T011). Each action is a public endpoint: it checks for
// an active account before it looks at its input (docs/DECISIONS.md, 024).
// The basket screens are T012.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";
import {
  type ConfirmBasketOutcome,
  confirmBasket as runConfirmation,
} from "@/lib/reservations/confirmation";
import {
  type ConfirmBasketErrors,
  confirmBasketFieldErrors,
  confirmBasketSchema,
} from "@/lib/reservations/confirmation-schemas";

export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type ConfirmBasketResult =
  | Refusal
  | { status: "invalid-fields"; errors: ConfirmBasketErrors }
  | ConfirmBasketOutcome;

export async function confirmBasket(
  input: unknown,
): Promise<ConfirmBasketResult> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = confirmBasketSchema.safeParse(input);
  if (!parsed.success) {
    const errors = confirmBasketFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }

  // The reservation belongs to the signed-in account: nothing in the input
  // says who books. Confirmation is one transaction (stock rule 3).
  return attempt("Basket confirmation failed", async () => {
    const outcome = await db.$transaction((tx) =>
      runConfirmation(tx, {
        coachId: access.user.id,
        teamName: parsed.data.teamName,
        submissionId: parsed.data.submissionId,
        lines: parsed.data.lines,
      }),
    );
    // A reservation now exists for this account: the screens read again.
    if (outcome.status === "booked" || outcome.status === "already-booked") {
      refresh();
    }
    return outcome;
  });
}
