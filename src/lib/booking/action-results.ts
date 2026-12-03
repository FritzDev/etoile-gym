// The results the booking window Server Actions answer with. They live in
// src/lib, not in the actions module, so the message map can read them without
// src/lib importing from src/app (CLAUDE.md, "Layout").
import type { BookingWindowErrors } from "@/lib/booking/booking-window-schemas";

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
