"use server";

// The basket screen's Server Actions: reading the stock of the lines the phone
// holds, and confirming them with the engine of T011. Each action is a public
// endpoint: it checks for an active account before it looks at its input
// (docs/DECISIONS.md, 024).
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import { basketAvailabilityInputSchema } from "@/lib/basket/basket";
import {
  type BasketAvailabilityLine,
  readBasketAvailability as readAvailability,
} from "@/lib/basket/basket-availability";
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

export type Refusal =
  | { status: "signed-out" }
  | { status: "forbidden" }
  | { status: "invalid" }
  | { status: "failed" };

export type ConfirmBasketResult =
  | Refusal
  | { status: "invalid-fields"; errors: ConfirmBasketErrors }
  | ConfirmBasketOutcome;

// The basket lives on the phone, so the screen must ask for the stock of the
// lines it holds. Reading never writes: it is safe to call on every load.
export type BasketAvailabilityResult =
  | Refusal
  | { status: "available"; lines: BasketAvailabilityLine[] };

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

export async function readBasketAvailability(
  input: unknown,
): Promise<BasketAvailabilityResult> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = basketAvailabilityInputSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Basket availability read failed", async () => ({
    status: "available" as const,
    lines: await readAvailability(db, parsed.data.variantIds),
  }));
}
