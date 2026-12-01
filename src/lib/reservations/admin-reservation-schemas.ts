// The inputs of the admin reservation actions. A bad id is a broken request,
// not a field to correct: the actions answer with their generic refusal
// (docs/DECISIONS.md, 024).
import { z } from "zod";

// The four statuses of the life cycle (docs/GLOSSARY.md). The database enforces
// the same list with a check constraint (docs/DECISIONS.md, 028).
export const reservationStatusSchema = z.enum([
  "RESERVED",
  "CHECKED_OUT",
  "RETURNED",
  "CANCELLED",
]);

export const reservationIdSchema = z.uuid();

export const checkOutReservationSchema = z.object({
  reservationId: reservationIdSchema,
});

export const cancelAdminReservationSchema = z.object({
  reservationId: reservationIdSchema,
});

export type CheckOutReservationInput = z.infer<
  typeof checkOutReservationSchema
>;
export type CancelAdminReservationInput = z.infer<
  typeof cancelAdminReservationSchema
>;
