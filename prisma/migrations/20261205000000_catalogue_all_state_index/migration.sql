-- The admin catalogue's « Tous » filter reads every model, without a state
-- predicate (docs/DECISIONS.md, 049). Neither the active partial index of 044
-- nor the archived one of 048 can serve that order, so this full index carries
-- the name key and the id that make the cursor unique for every state.

CREATE INDEX "CostumeModel_all_list_idx"
  ON "CostumeModel" (public."catalogue_name_key"("name"), "id");
