-- Teams (« Équipes ») and their coaches (docs/DECISIONS.md, 034). The
-- extension and the function below let a unique index compare names without
-- their accents: `unaccent` is only STABLE, so it cannot go in an index
-- directly, and a small IMMUTABLE SQL function wraps it.

-- This migration also keeps the reservations of a database that already has
-- some (a developer's, or the integration one): each gets a team built from
-- the name it stored. Nothing is deployed yet, so this is only a courtesy, not
-- a data migration the product relies on.

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS unaccent;

-- CreateFunction
CREATE FUNCTION "team_name_key"(text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT lower(public.unaccent($1)) $$;

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "deactivatedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_CoachTeams" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_CoachTeams_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "Team_deactivatedAt_idx" ON "Team"("deactivatedAt");

-- CreateIndex
CREATE INDEX "_CoachTeams_B_index" ON "_CoachTeams"("B");

-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN "teamId" TEXT;

-- The teams of the reservations already stored, one per name as the database
-- compares it. The name is cleaned the way the product now stores it: without
-- the formatting characters the check refuses, with single spaces, trimmed and
-- cut to 100 characters. A name left blank becomes one shared « Équipe sans
-- nom », so the check holds and the backfill never aborts.
-- --- backfill:start
WITH "cleaned" AS (
  SELECT "id",
         btrim(left(regexp_replace(normalize(regexp_replace("teamName",
           '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]', '', 'g'), NFC),
           '[[:space:]\u00A0\u2007\u202F]+', ' ', 'g'), 100), ' ') AS "name"
  FROM "Reservation"
), "named" AS (
  SELECT "id",
         CASE WHEN "name" = '' THEN 'Équipe sans nom' ELSE "name" END AS "name"
  FROM "cleaned"
)
INSERT INTO "Team" ("id", "name", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "name", now(), now()
FROM (
  SELECT DISTINCT ON ("team_name_key"("name")) "name"
  FROM "named"
  ORDER BY "team_name_key"("name")
) AS "groups";

-- Joined on the normalized key, not on the exact spelling: a reservation whose
-- name differs by case or accents from the team's chosen spelling still gets
-- its team, so the NOT NULL below cannot abort.
UPDATE "Reservation" AS "r"
SET "teamId" = "t"."id"
FROM (
  SELECT "id",
         CASE WHEN "name" = '' THEN 'Équipe sans nom' ELSE "name" END AS "name"
  FROM (
    SELECT "id",
           btrim(left(regexp_replace(normalize(regexp_replace("teamName",
             '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]', '', 'g'), NFC),
             '[[:space:]\u00A0\u2007\u202F]+', ' ', 'g'), 100), ' ') AS "name"
    FROM "Reservation"
  ) AS "cleaned"
) AS "n"
JOIN "Team" AS "t" ON "team_name_key"("t"."name") = "team_name_key"("n"."name")
WHERE "n"."id" = "r"."id";
-- --- backfill:end

ALTER TABLE "Reservation" ALTER COLUMN "teamId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Reservation_teamId_idx" ON "Reservation"("teamId");

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CoachTeams" ADD CONSTRAINT "_CoachTeams_A_fkey" FOREIGN KEY ("A") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CoachTeams" ADD CONSTRAINT "_CoachTeams_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Written by hand: Prisma cannot declare check constraints or expression
-- indexes. Team names have one spelling (NFC, single spaces, none at either
-- end), are never blank, hold at most 100 characters, and are unique ignoring
-- case and accents.
ALTER TABLE "Team" ADD CONSTRAINT "Team_name_check" CHECK (
  "name" <> ''
  AND char_length("name") <= 100
  AND "name" IS NFC NORMALIZED
  AND "name" = btrim(regexp_replace("name", '[[:space:]\u00A0\u2007\u202F]+', ' ', 'g'), ' ')
  -- A name made only of formatting characters renders as nothing. PostgreSQL's
  -- [[:space:]] does not count them as spaces, so they are named here.
  AND "name" !~ '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]'
);
CREATE UNIQUE INDEX "Team_name_key" ON "Team" ("team_name_key"("name"));
