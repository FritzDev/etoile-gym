"use server";

// The my-reservations actions: cancelling a reservation, removing one of
// its lines and changing a line's quantity. Each action is a public
// endpoint: it checks for an active account before it looks at its input
// (docs/DECISIONS.md, 024). The coach is the signed-in account, never an
// id in the input, so no one can act on another coach's reservation,
// whatever they send.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";
import {
  cancelMyReservationSchema,
  changeMyReservationLineSchema,
  removeMyReservationLineSchema,
} from "@/lib/reservations/my-reservation-schemas";
import {
  type CancelMyReservationResult,
  type ChangeMyLineResult,
  type RemoveMyLineResult,
  cancelMyReservation as runCancel,
  changeMyReservationLine as runChange,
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
export type ChangeMyReservationLineActionResult = Refusal | ChangeMyLineResult;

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

export async function changeMyReservationLine(
  input: unknown,
): Promise<ChangeMyReservationLineActionResult> {
  const access = await checkAccess("COACH");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = changeMyReservationLineSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  // One transaction: the engine holds the reservation row, and re-books the
  // difference under the confirmation's own checks when the quantity rises
  // (docs/DECISIONS.md, 062).
  return attempt("Reservation line change failed", async () => {
    const result = await db.$transaction((tx) =>
      runChange(tx, {
        coachId: access.user.id,
        reservationId: parsed.data.reservationId,
        lineId: parsed.data.lineId,
        quantity: parsed.data.quantity,
      }),
    );
    if (result.status === "changed") {
      refresh();
    }
    return result;
  });
}
