// The inputs of the my-reservations actions. A bad id is a broken request,
// not a field to correct: the actions answer with their generic refusal, the
// same as for a reservation that is not the caller's.
import { z } from "zod";
import { largestQuantity } from "@/lib/reservations/confirmation-schemas";

export const cancelMyReservationSchema = z.object({
  reservationId: z.uuid(),
});

export const removeMyReservationLineSchema = z.object({
  reservationId: z.uuid(),
  lineId: z.uuid(),
});

// Changing a line's quantity: at least 1, because removing the line is the
// explicit action for 0 (docs/DECISIONS.md, 062), and never more than a
// confirmation would accept (the same bound as a basket line).
export const changeMyReservationLineSchema = z.object({
  reservationId: z.uuid(),
  lineId: z.uuid(),
  quantity: z
    .number({ error: "Saisissez une quantité." })
    .int({ error: "La quantité doit être un nombre entier." })
    .min(1, { error: "La quantité doit être supérieure à 0." })
    .max(largestQuantity, { error: "La quantité est trop grande." }),
});

export type CancelMyReservationInput = z.infer<
  typeof cancelMyReservationSchema
>;
export type RemoveMyReservationLineInput = z.infer<
  typeof removeMyReservationLineSchema
>;
export type ChangeMyReservationLineInput = z.infer<
  typeof changeMyReservationLineSchema
>;
