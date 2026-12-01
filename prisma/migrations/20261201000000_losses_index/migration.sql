-- Written by hand: Prisma cannot declare partial indexes
-- (prisma/schema.prisma, "Prisma cannot declare check constraints").

-- Serves the losses read: only a return sets a returned quantity, and only a
-- line that lost something is a loss. The read filters on exactly this
-- predicate and joins each returned reservation's lines by "reservationId".
CREATE INDEX "ReservationLine_losses_idx"
  ON "ReservationLine" ("reservationId")
  WHERE "returnedQty" IS NOT NULL AND "returnedQty" < "quantity";
