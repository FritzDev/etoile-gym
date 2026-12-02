import { Hint } from "@/components/hint";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import { bookingWindowStatusMessage } from "@/lib/booking/messages";
import { db } from "@/lib/core/db";

// What every signed-in account reads about new reservations. Read at request
// time: booking can be opened or closed while the app stays online.
export async function BookingWindowNotice() {
  const status = await bookingWindowStatus(db);

  return (
    <Hint
      tone={status.state === "open" ? "info" : "warning"}
      title="Réservations"
    >
      {bookingWindowStatusMessage(status)}
    </Hint>
  );
}
