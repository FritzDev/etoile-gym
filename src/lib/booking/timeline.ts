// Where the booking window's period stands on the admin screen's timeline.
// Display only: whether booking is open is decided by the database's clock
// (src/lib/booking/booking-window.ts). The caller passes the instant it draws
// the screen at, so a test can pin it.
export type BookingWindowTimeline = {
  // How much of the period has passed, as a percentage from 0 to 100. A period
  // stopped by hand stops where it was closed.
  progress: number;
  // Where "today" sits on the period, as a percentage from 0 to 100.
  marker: number;
};

export function bookingWindowTimeline(
  window: { opensAt: Date; closesAt: Date; closedAt: Date | null },
  now: Date,
): BookingWindowTimeline {
  const total = window.closesAt.getTime() - window.opensAt.getTime();
  // saveBookingWindow refuses an empty period; a bad row still draws.
  if (total <= 0) {
    return { progress: 0, marker: 0 };
  }

  const position = (date: Date) =>
    Math.min(
      1,
      Math.max(0, (date.getTime() - window.opensAt.getTime()) / total),
    ) * 100;

  return {
    progress: position(window.closedAt ?? now),
    marker: position(now),
  };
}
