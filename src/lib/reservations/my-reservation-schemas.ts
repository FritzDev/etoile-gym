// The inputs of the my-reservations actions. A bad id is a broken request,
// not a field to correct: the actions answer with their generic refusal, the
// same as for a reservation that is not the caller's.
import { z } from "zod";

export const cancelMyReservationSchema = z.object({
  reservationId: z.uuid(),
});

export const removeMyReservationLineSchema = z.object({
  reservationId: z.uuid(),
  lineId: z.uuid(),
});

export type CancelMyReservationInput = z.infer<
  typeof cancelMyReservationSchema
>;
export type RemoveMyReservationLineInput = z.infer<
  typeof removeMyReservationLineSchema
>;
