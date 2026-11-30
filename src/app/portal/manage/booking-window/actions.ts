"use server";

// Managing the booking window. Each action is a public endpoint: it checks for
// an admin before it looks at its input (docs/DECISIONS.md, 024).
import { refresh } from "next/cache";
import { checkAccess } from "@/lib/auth/session";
import * as booking from "@/lib/booking/booking-window";
import {
  type BookingWindowErrors,
  bookingWindowFieldErrors,
  bookingWindowSchema,
} from "@/lib/booking/booking-window-schemas";
import { closingAfterOpeningMessage } from "@/lib/booking/messages";
import { parseParisDateTime } from "@/lib/core/dates";
import { db } from "@/lib/core/db";
import { logError } from "@/lib/core/log";

export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type SaveBookingWindowResult =
  | Refusal
  | { status: "invalid-fields"; errors: BookingWindowErrors }
  | { status: "saved" };

export type BookingWindowClosedResult =
  | Refusal
  | { status: "closed" | "reopened" | "not-found" };

export async function saveBookingWindow(
  input: unknown,
): Promise<SaveBookingWindowResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  const parsed = bookingWindowSchema.safeParse(input);
  if (!parsed.success) {
    const errors = bookingWindowFieldErrors(parsed.error);
    return Object.keys(errors).length > 0
      ? { status: "invalid-fields", errors }
      : { status: "invalid" };
  }
  const opensAt = parseParisDateTime(parsed.data.opensAt);
  const closesAt = parseParisDateTime(parsed.data.closesAt);
  if (!opensAt || !closesAt) {
    return { status: "invalid" };
  }

  return attempt("Booking window save failed", async () => {
    const result = await booking.saveBookingWindow(db, { opensAt, closesAt });
    if (result.status === "period-invalid") {
      return {
        status: "invalid-fields" as const,
        errors: { closesAt: closingAfterOpeningMessage },
      };
    }
    refresh();
    return result;
  });
}

export async function closeBooking(): Promise<BookingWindowClosedResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeClosed(true);
}

export async function reopenBooking(): Promise<BookingWindowClosedResult> {
  const access = await checkAccess("ADMIN");
  if (!access.allowed) {
    return { status: access.reason };
  }
  return changeClosed(false);
}

async function changeClosed(
  closed: boolean,
): Promise<BookingWindowClosedResult> {
  return attempt(
    closed ? "Booking close failed" : "Booking reopen failed",
    async () => {
      const result = await booking.setBookingClosed(db, { closed });
      refresh();
      return result;
    },
  );
}

// Not exported: every export of this file is an action anyone can call.

async function attempt<T>(
  context: string,
  work: () => Promise<T>,
): Promise<T | { status: "failed" }> {
  try {
    return await work();
  } catch (error) {
    logError(context, error);
    return { status: "failed" };
  }
}
