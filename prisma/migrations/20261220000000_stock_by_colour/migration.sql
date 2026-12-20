-- An article can count its stock per size and colour (docs/DECISIONS.md, 079).
-- Additive: the release before it keeps working on every row it can have
-- written. It reads and writes the "Variant" view (docs/DECISIONS.md, 078),
-- which has neither new column: its inserts leave "colourId" null and the flag
-- false, which is exactly what it means by a variant, and the unique index
-- below refuses what the previous one refused (two colourless variants of one
-- size). Every existing row is kept as it is.

-- AlterTable
ALTER TABLE "ArticleModel" ADD COLUMN "stockByColour" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ArticleVariant" ADD COLUMN "colourId" TEXT;

-- AddForeignKey: a colour that a variant uses cannot be deleted.
ALTER TABLE "ArticleVariant"
  ADD CONSTRAINT "ArticleVariant_colourId_fkey"
  FOREIGN KEY ("colourId") REFERENCES "Colour"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex: serves the foreign key, whose Restrict looks up the variants of a colour.
CREATE INDEX "ArticleVariant_colourId_idx" ON "ArticleVariant"("colourId");

-- A size is unique per model and colour. NULLS NOT DISTINCT keeps two
-- colourless variants of one size refused, as the index it replaces did: without
-- it, null colours would never collide. Written by hand: Prisma cannot declare
-- it, and `prisma migrate diff` does not see the difference. The old index
-- goes in the same transaction, so no write ever meets neither of them.
DROP INDEX "ArticleVariant_articleModelId_sizeValue_key";

CREATE UNIQUE INDEX "ArticleVariant_articleModelId_sizeValue_colourId_key"
  ON "ArticleVariant" ("articleModelId", "sizeValue", "colourId")
  NULLS NOT DISTINCT;
