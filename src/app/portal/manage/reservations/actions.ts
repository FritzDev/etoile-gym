"use server";

// The admin's reservation actions: checking out, cancelling and recording
// returns. Each action is a public endpoint: it checks for an admin before it
// looks at its input (docs/DECISIONS.md, 024). A coach therefore cannot call
// any of them, even directly.
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import { attempt } from "@/lib/core/attempt";
import { db } from "@/lib/core/db";
import {
  cancelAdminReservationSchema,
  checkOutReservationSchema,
  recordReturnSchema,
} from "@/lib/reservations/admin-reservation-schemas";
import {
  type CancelReservationResult,
  type CheckOutReservationResult,
  cancelReservation as runCancel,
  checkOutReservation as runCheckOut,
} from "@/lib/reservations/admin-reservations";
import {
  type RecordReturnResult,
  recordReturn as runReturn,
} from "@/lib/reservations/returns";

export type Refusal =
  | { status: "signed-out" }
  | { status: "forbidden" }
  | { status: "invalid" }
  | { status: "failed" };

export type CheckOutReservationActionResult =
  | Refusal
  | CheckOutReservationResult;
export type CancelAdminReservationActionResult =
  | Refusal
  | CancelReservationResult;
export type RecordReturnActionResult = Refusal | RecordReturnResult;

export async function checkOutReservation(
  input: unknown,
): Promise<CheckOutReservationActionResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = checkOutReservationSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  // One transaction: the status change is conditional on the version the
  // handout screen showed and locks the row (stock rule 6). A checkout does
  // not move stock: the reservation already holds it. A refusal re-reads the
  // page too: another admin or the coach changed the reservation meanwhile,
  // so the handout must show its real state (or the page's absence) rather
  // than the stale one the admin is looking at.
  return attempt("Reservation checkout failed", async () => {
    const result = await db.$transaction((tx) =>
      runCheckOut(tx, {
        reservationId: parsed.data.reservationId,
        adminId: access.user.id,
        version: parsed.data.version,
      }),
    );
    refresh();
    return result;
  });
}

export async function cancelReservation(
  input: unknown,
): Promise<CancelAdminReservationActionResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = cancelAdminReservationSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  // One transaction: the conditional status change locks the reservation, then
  // its open lines' stock goes back (stock rules 6 and 7). As on checkout, a
  // refusal re-reads the page: it was changed by someone else.
  return attempt("Reservation cancel failed", async () => {
    const result = await db.$transaction((tx) =>
      runCancel(tx, { reservationId: parsed.data.reservationId }),
    );
    refresh();
    return result;
  });
}

export async function recordReturn(
  input: unknown,
): Promise<RecordReturnActionResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = recordReturnSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "invalid" };
  }

  // One transaction: the conditional status change locks the reservation, then
  // every open line's returned quantity is set and the stock moves once
  // (stock rules 4, 6 and 8). As on checkout, a refusal re-reads the page:
  // another admin changed the reservation or its return meanwhile.
  return attempt("Return recording failed", async () => {
    const result = await db.$transaction((tx) =>
      runReturn(tx, {
        reservationId: parsed.data.reservationId,
        adminId: access.user.id,
        lines: parsed.data.lines,
      }),
    );
    refresh();
    return result;
  });
}
