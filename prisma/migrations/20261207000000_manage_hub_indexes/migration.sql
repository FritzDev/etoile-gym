-- The Gestion hub lists the oldest reservations that still need an action, and
-- counts each status (docs/DECISIONS.md, 055).
--
-- Written by hand: Prisma cannot declare partial indexes. The status counters
-- read Reservation_list_status_created_idx, whose first column is the status.
-- This one carries the hub's order for the two statuses it lists, so the
-- database returns the five rows without sorting every open reservation.
CREATE INDEX "Reservation_hub_pending_idx"
  ON "Reservation" ("createdAt", "id")
  WHERE "status" IN ('RESERVED', 'CHECKED_OUT');

-- The hub's counter counts the same lines as the losses list. The existing
-- ReservationLine_losses_idx already carries that predicate; the count adds
-- removedAt IS NULL, which the index keeps as a filter, not a column.
