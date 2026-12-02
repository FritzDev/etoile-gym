-- The coaches' catalogue reads one page at a time (docs/DECISIONS.md, 041).
--
-- The search ignores case and accents the way a coach types on a phone, and the
-- list orders by that same key so the cursor is stable. `unaccent` is only
-- STABLE, so an IMMUTABLE SQL function wraps it for the index, as the teams'
-- name key already does (docs/DECISIONS.md, 034).

CREATE EXTENSION IF NOT EXISTS unaccent;

-- CreateFunction
CREATE FUNCTION "catalogue_name_key"(text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT btrim(regexp_replace(lower(public.unaccent($1)), '\s+', ' ', 'g')) $$;

-- Written by hand: Prisma cannot declare an expression index. It serves the
-- list's order and its cursor; the archived rows are not listed.
CREATE INDEX "CostumeModel_catalogue_idx"
  ON "CostumeModel" (public."catalogue_name_key"("name"), "id")
  WHERE "archivedAt" IS NULL;

-- Serves the join from a model to its active variants, which the list and the
-- size options both read.
CREATE INDEX "Variant_costumeModelId_archivedAt_idx"
  ON "Variant" ("costumeModelId", "archivedAt");
