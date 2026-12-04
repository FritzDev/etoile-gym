-- Every other list reads one page at a time (docs/DECISIONS.md, 044 and 048).
--
-- Written by hand: Prisma cannot declare expression indexes. Each index has
-- the columns of the list's order, then the id that makes the cursor unique.
-- The name keys already ignore case and accents, as the search does.

-- The accounts list, and a team's coach list: name, then id.
CREATE INDEX "User_list_name_idx"
  ON "User" (public."catalogue_name_key"("name"), "id");

-- The teams list: the name key, then id. The unique name index cannot serve
-- the order alone because it does not carry the id.
CREATE INDEX "Team_list_name_idx"
  ON "Team" ("team_name_key"("name"), "id");

-- The colours list: their order, then the name key and id.
CREATE INDEX "Colour_list_order_idx"
  ON "Colour" ("sortOrder", "colour_name_key"("name"), "id");

-- The admin catalogue's archived section. The active list keeps the partial
-- index of its own migration.
CREATE INDEX "CostumeModel_archived_list_idx"
  ON "CostumeModel" (public."catalogue_name_key"("name"), "id")
  WHERE "archivedAt" IS NOT NULL;

-- The admin reservations list: most recent first, then id. A chosen status or
-- team narrows it before this order.
CREATE INDEX "Reservation_list_created_idx"
  ON "Reservation" ("createdAt" DESC, "id" DESC);

CREATE INDEX "Reservation_list_status_created_idx"
  ON "Reservation" ("status", "createdAt" DESC, "id" DESC);

CREATE INDEX "Reservation_list_team_created_idx"
  ON "Reservation" ("teamId", "createdAt" DESC, "id" DESC);

-- A coach's own reservations: their rows only, most recent first.
CREATE INDEX "Reservation_list_coach_created_idx"
  ON "Reservation" ("coachId", "createdAt" DESC, "id" DESC);

-- The losses list: a return's date, most recent first.
CREATE INDEX "Reservation_list_returned_idx"
  ON "Reservation" ("returnedAt" DESC)
  WHERE "status" = 'RETURNED';
