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

// The checkout also names the reservation's version, as the handout screen
// loaded it: a coach's line change that landed meanwhile (a removed line, or
// another quantity) moves "updatedAt", and the checkout is refused as stale
// rather than handing out what the old page said (docs/DECISIONS.md, 065).
// The screen reloads and sends the new version.
export const checkOutReservationSchema = z.object({
  reservationId: reservationIdSchema,
  version: z.iso.datetime(),
});

export const cancelAdminReservationSchema = z.object({
  reservationId: reservationIdSchema,
});

// What the return form sends: the quantity that came back on one line. The
// upper bound is what was booked, which only the database knows: the engine
// checks it (src/lib/reservations/returns.ts).
export const returnLineSchema = z.object({
  lineId: z.uuid(),
  returnedQty: z.number().int().min(0),
});

export const recordReturnSchema = z.object({
  reservationId: reservationIdSchema,
  // One answer per line that was not removed: the engine refuses a line
  // without one, so a return sets a returned quantity on every open line
  // (docs/DECISIONS.md, 028).
  lines: z.array(returnLineSchema).min(1),
});

export type CheckOutReservationInput = z.infer<
  typeof checkOutReservationSchema
>;
export type CancelAdminReservationInput = z.infer<
  typeof cancelAdminReservationSchema
>;
export type RecordReturnInput = z.infer<typeof recordReturnSchema>;
