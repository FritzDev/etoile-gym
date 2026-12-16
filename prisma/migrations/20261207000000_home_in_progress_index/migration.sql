-- The coach's home screen counts their reservations in progress and shows the
-- most recent ones. Both read one coach's rows only and skip the settled ones,
-- so one partial index serves the count and the order.
CREATE INDEX "Reservation_home_in_progress_idx"
  ON "Reservation" ("coachId", "createdAt" DESC, "id" DESC)
  WHERE "status" IN ('RESERVED', 'CHECKED_OUT');
