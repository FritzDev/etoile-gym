-- Colours become rows admins keep, instead of an enum (docs/DECISIONS.md, 036).
-- Nothing is deployed yet, so the 17 colours the enum held are inserted with
-- fixed ids here, and every existing VariantColor row is pointed at its row.
-- A colour is deactivated rather than deleted; a variant's colours restrict
-- its deletion.

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS unaccent;

-- CreateFunction
CREATE FUNCTION "colour_name_key"(text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT lower(public.unaccent($1)) $$;

-- CreateTable
CREATE TABLE "Colour" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hex" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "deactivatedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Colour_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Colour_deactivatedAt_idx" ON "Colour"("deactivatedAt");

-- Written by hand: Prisma cannot declare check constraints or expression
-- indexes. A name has one spelling (NFC, single spaces, none at either end),
-- is never blank, holds at most 50 characters, and is unique ignoring case and
-- accents. The swatch is a lowercase #rrggbb.
ALTER TABLE "Colour" ADD CONSTRAINT "Colour_name_check" CHECK (
  "name" <> ''
  AND char_length("name") <= 50
  AND "name" IS NFC NORMALIZED
  AND "name" = btrim(regexp_replace("name", '[[:space:]\u00A0\u2007\u202F]+', ' ', 'g'), ' ')
  AND "name" !~ '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]'
);
ALTER TABLE "Colour" ADD CONSTRAINT "Colour_hex_check" CHECK (
  "hex" ~ '^#[0-9a-f]{6}$'
);
CREATE UNIQUE INDEX "Colour_name_key" ON "Colour" ("colour_name_key"("name"));

-- The 17 colours of the fixed list 033 replaced, with their French names, the
-- filter's order and a swatch. The ids are the ones of
-- src/lib/catalogue/colors.ts, which the seed and the tests use.
-- --- colours:start
INSERT INTO "Colour" ("id", "name", "hex", "sortOrder", "updatedAt") VALUES
  ('c0100000-0000-7000-8000-000000000001', 'Noir', '#000000', 0, now()),
  ('c0100000-0000-7000-8000-000000000002', 'Blanc', '#ffffff', 1, now()),
  ('c0100000-0000-7000-8000-000000000003', 'Gris', '#808080', 2, now()),
  ('c0100000-0000-7000-8000-000000000004', 'Argenté', '#c0c0c0', 3, now()),
  ('c0100000-0000-7000-8000-000000000005', 'Doré', '#d4af37', 4, now()),
  ('c0100000-0000-7000-8000-000000000006', 'Beige', '#f5f5dc', 5, now()),
  ('c0100000-0000-7000-8000-000000000007', 'Marron', '#8b4513', 6, now()),
  ('c0100000-0000-7000-8000-000000000008', 'Rouge', '#e30613', 7, now()),
  ('c0100000-0000-7000-8000-000000000009', 'Rose', '#ff69b4', 8, now()),
  ('c0100000-0000-7000-8000-000000000010', 'Orange', '#ff7f00', 9, now()),
  ('c0100000-0000-7000-8000-000000000011', 'Jaune', '#ffd700', 10, now()),
  ('c0100000-0000-7000-8000-000000000012', 'Vert', '#008000', 11, now()),
  ('c0100000-0000-7000-8000-000000000013', 'Kaki', '#c3b091', 12, now()),
  ('c0100000-0000-7000-8000-000000000014', 'Bleu', '#0000ff', 13, now()),
  ('c0100000-0000-7000-8000-000000000015', 'Bleu marine', '#032038', 14, now()),
  ('c0100000-0000-7000-8000-000000000016', 'Violet', '#800080', 15, now()),
  ('c0100000-0000-7000-8000-000000000017', 'Multicolore', '#6b7280', 16, now());
-- --- colours:end

-- AlterTable
ALTER TABLE "VariantColor" ADD COLUMN "colourId" TEXT;

-- --- backfill:start
UPDATE "VariantColor" SET "colourId" = CASE "color"::text
  WHEN 'BLACK' THEN 'c0100000-0000-7000-8000-000000000001'
  WHEN 'WHITE' THEN 'c0100000-0000-7000-8000-000000000002'
  WHEN 'GREY' THEN 'c0100000-0000-7000-8000-000000000003'
  WHEN 'SILVER' THEN 'c0100000-0000-7000-8000-000000000004'
  WHEN 'GOLD' THEN 'c0100000-0000-7000-8000-000000000005'
  WHEN 'BEIGE' THEN 'c0100000-0000-7000-8000-000000000006'
  WHEN 'BROWN' THEN 'c0100000-0000-7000-8000-000000000007'
  WHEN 'RED' THEN 'c0100000-0000-7000-8000-000000000008'
  WHEN 'PINK' THEN 'c0100000-0000-7000-8000-000000000009'
  WHEN 'ORANGE' THEN 'c0100000-0000-7000-8000-000000000010'
  WHEN 'YELLOW' THEN 'c0100000-0000-7000-8000-000000000011'
  WHEN 'GREEN' THEN 'c0100000-0000-7000-8000-000000000012'
  WHEN 'KHAKI' THEN 'c0100000-0000-7000-8000-000000000013'
  WHEN 'BLUE' THEN 'c0100000-0000-7000-8000-000000000014'
  WHEN 'NAVY' THEN 'c0100000-0000-7000-8000-000000000015'
  WHEN 'PURPLE' THEN 'c0100000-0000-7000-8000-000000000016'
  WHEN 'MULTICOLOUR' THEN 'c0100000-0000-7000-8000-000000000017'
END;
-- --- backfill:end

-- AlterTable
ALTER TABLE "VariantColor" ALTER COLUMN "colourId" SET NOT NULL,
DROP CONSTRAINT "VariantColor_pkey",
DROP COLUMN "color",
ADD CONSTRAINT "VariantColor_pkey" PRIMARY KEY ("variantId", "colourId");

-- DropEnum
DROP TYPE "Color";

-- CreateIndex
CREATE INDEX "VariantColor_colourId_idx" ON "VariantColor"("colourId");

-- AddForeignKey
ALTER TABLE "VariantColor" ADD CONSTRAINT "VariantColor_colourId_fkey" FOREIGN KEY ("colourId") REFERENCES "Colour"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
