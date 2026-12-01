"use server";

// The my-reservations actions: cancelling a reservation and removing one of
// its lines. Each action is a public endpoint: it checks for an active
// account before it looks at its input (docs/DECISIONS.md, 024). The coach is
// the signed-in account, never an id in the input, so no one can act on
// another coach's reservation, whatever they send.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";
import {
  cancelMyReservationSchema,
  removeMyReservationLineSchema,
} from "@/lib/reservations/my-reservation-schemas";
import {
  type CancelMyReservationResult,
  type RemoveMyLineResult,
  cancelMyReservation as runCancel,
  removeMyReservationLine as runRemove,
} from "@/lib/reservations/my-reservations";

export type Refusal =
  | { status: "signed-out" }
  | { status: "forbidden" }
  | { status: "invalid" }
  | { status: "failed" };

export type CancelMyReservationActionResult =
  | Refusal
  | CancelMyReservationResult;
export type RemoveMyReservationLineActionResult = Refusal | RemoveMyLineResult;

export async function cancelMyReservation(
  input: unknown,
): Promise<CancelMyReservationActionResult> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = cancelMyReservationSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  // One transaction, whatever the booking window says: cancelling and
  // removing are allowed even once booking is closed (docs/DECISIONS.md,
  // 010), so the window is not read here.
  return attempt("Reservation cancel failed", async () => {
    const result = await db.$transaction((tx) =>
      runCancel(tx, {
        coachId: access.user.id,
        reservationId: parsed.data.reservationId,
      }),
    );
    if (result.status === "cancelled") {
      refresh();
    }
    return result;
  });
}

export async function removeMyReservationLine(
  input: unknown,
): Promise<RemoveMyReservationLineActionResult> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = removeMyReservationLineSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  return attempt("Reservation line removal failed", async () => {
    const result = await db.$transaction((tx) =>
      runRemove(tx, {
        coachId: access.user.id,
        reservationId: parsed.data.reservationId,
        lineId: parsed.data.lineId,
      }),
    );
    if (result.status === "removed") {
      refresh();
    }
    return result;
  });
}
