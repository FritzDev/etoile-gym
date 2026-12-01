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
import { attempt } from "@/lib/core/attempt";
import { resolveParisDateTimeInput } from "@/lib/core/dates";
import { db } from "@/lib/core/db";

export type Refusal = {
  status: "signed-out" | "forbidden" | "invalid" | "failed";
};

export type SaveBookingWindowResult =
  | Refusal
  | { status: "invalid-fields"; errors: BookingWindowErrors }
  | {
      status: "saved";
      // A manual close still stops booking, whatever the new dates say.
      manuallyClosed: boolean;
    };

export type BookingWindowClosedResult =
  | Refusal
  | { status: "not-found" }
  | { status: "closed" }
  | { status: "reopened"; booking: "open" | "not-open" | "closed" };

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

  return attempt("Booking window save failed", async () => {
    // The screen reads before it writes: a field the admin left as it was keeps
    // its stored instant, which the typed Paris time cannot say (see
    // resolveParisDateTimeInput).
    const current = await booking.bookingWindowStatus(db);
    const opensAt = resolveParisDateTimeInput(
      parsed.data.opensAt,
      current.window?.opensAt ?? null,
    );
    const closesAt = resolveParisDateTimeInput(
      parsed.data.closesAt,
      current.window?.closesAt ?? null,
    );
    if (!opensAt || !closesAt) {
      return { status: "invalid" as const };
    }

    const result = await booking.saveBookingWindow(db, { opensAt, closesAt });
    if (result.status === "period-invalid") {
      return {
        status: "invalid-fields" as const,
        errors: { closesAt: closingAfterOpeningMessage },
      };
    }
    refresh();
    return {
      status: result.status,
      manuallyClosed: current.window?.closedAt != null,
    };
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
