import { CalendarClockIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import { bookingWindowStatusMessage } from "@/lib/booking/messages";
import { db } from "@/lib/core/db";

// What every signed-in account reads about new reservations. Read at request
// time: booking can be opened or closed while the app stays online.
export async function BookingWindowNotice() {
  const status = await bookingWindowStatus(db);

  return (
    <Card size="sm" data-state={status.state}>
      <CardContent className="flex items-start gap-3">
        <CalendarClockIcon
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-muted-foreground"
        />
        <div className="min-w-0">
          <p className="font-medium">Réservations</p>
          <p className="text-muted-foreground">
            {bookingWindowStatusMessage(status)}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
