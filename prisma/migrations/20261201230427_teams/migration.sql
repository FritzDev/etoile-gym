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

-- The teams of the reservations already stored, one per spelling-insensitive
-- name. A name longer than 100 characters is cut, as the product now forbids.
INSERT INTO "Team" ("id", "name", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text,
       left(btrim(regexp_replace(normalize(min("teamName"), NFC),
         '[[:space:]\u00A0\u2007\u202F]+', ' ', 'g'), ' '), 100),
       now(), now()
FROM "Reservation"
GROUP BY "team_name_key"("teamName");

UPDATE "Reservation" AS "r"
SET "teamId" = "t"."id"
FROM "Team" AS "t"
WHERE "t"."name" = left(btrim(regexp_replace(normalize("r"."teamName", NFC),
        '[[:space:]\u00A0\u2007\u202F]+', ' ', 'g'), ' '), 100);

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
