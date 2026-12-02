-- Colours belong to the costume model, not to its sizes (docs/DECISIONS.md,
-- 045). Nothing is deployed yet: the model's variants' colours become the
-- model's colours, and the COLOR variants, whose stock per colour is not
-- modelled, are removed with their lines. A reservation left without a line is
-- removed too: it would hold stock and a history it can no longer explain.
-- Every variant then has a size from the fixed lists, so the SizeType enum
-- loses COLOR and the check loses its COLOR branch.

-- CreateTable
CREATE TABLE "CostumeModelColour" (
    "costumeModelId" TEXT NOT NULL,
    "colourId" TEXT NOT NULL,

    CONSTRAINT "CostumeModelColour_pkey" PRIMARY KEY ("costumeModelId","colourId")
);

-- CreateIndex
CREATE INDEX "CostumeModelColour_colourId_idx" ON "CostumeModelColour"("colourId");

-- AddForeignKey
ALTER TABLE "CostumeModelColour" ADD CONSTRAINT "CostumeModelColour_costumeModelId_fkey" FOREIGN KEY ("costumeModelId") REFERENCES "CostumeModel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostumeModelColour" ADD CONSTRAINT "CostumeModelColour_colourId_fkey" FOREIGN KEY ("colourId") REFERENCES "Colour"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- --- backfill:start
-- Every colour of a model's variants becomes a colour of the model, whatever
-- the variant's type. A model that had two sizes of one colour gets it once.
INSERT INTO "CostumeModelColour" ("costumeModelId", "colourId")
SELECT DISTINCT "v"."costumeModelId", "vc"."colourId"
FROM "VariantColor" "vc"
JOIN "Variant" "v" ON "v"."id" = "vc"."variantId"
ON CONFLICT DO NOTHING;
-- --- backfill:end

-- --- reset:start
DELETE FROM "ReservationLine"
WHERE "variantId" IN (
  SELECT "id" FROM "Variant" WHERE "sizeType" = 'COLOR'
);
DELETE FROM "Reservation"
WHERE NOT EXISTS (
  SELECT 1 FROM "ReservationLine"
  WHERE "ReservationLine"."reservationId" = "Reservation"."id"
);
DELETE FROM "Variant" WHERE "sizeType" = 'COLOR';
-- --- reset:end

-- DropTable
DROP TABLE "VariantColor";

-- DropConstraint
ALTER TABLE "Variant" DROP CONSTRAINT "Variant_size_check";

-- AlterTable: the enum loses COLOR. PostgreSQL cannot remove a value, so the
-- type is recreated; TEXT carries the rows across.
ALTER TABLE "Variant" ALTER COLUMN "sizeType" TYPE TEXT USING "sizeType"::text;
DROP TYPE "SizeType";
CREATE TYPE "SizeType" AS ENUM ('AGE', 'LETTER', 'NUMBER', 'ONE_SIZE', 'CUSTOM');
ALTER TABLE "Variant" ALTER COLUMN "sizeType" TYPE "SizeType" USING "sizeType"::"SizeType";

-- AlterTable
ALTER TABLE "Variant" ALTER COLUMN "sizeValue" SET NOT NULL;

-- Written by hand: Prisma cannot declare check constraints or unique indexes
-- with a condition it does not model. The lists are the ones of
-- src/lib/catalogue/sizes.ts: adding a value there needs this migration too.
ALTER TABLE "Variant" ADD CONSTRAINT "Variant_size_check" CHECK (
  "sizeValue" IS NOT NULL
  AND CASE "sizeType"
    WHEN 'AGE' THEN "sizeValue" IN (
      '2', '3', '4', '5', '6', '7', '8', '9', '10',
      '11', '12', '13', '14', '15', '16'
    )
    WHEN 'LETTER' THEN "sizeValue" IN (
      'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'
    )
    WHEN 'NUMBER' THEN "sizeValue" IN (
      '32', '34', '36', '38', '40', '42', '44', '46', '48', '50'
    )
    WHEN 'ONE_SIZE' THEN "sizeValue" IN ('ADULT', 'CHILD')
    WHEN 'CUSTOM' THEN "sizeValue" = 'CUSTOM'
    ELSE FALSE
  END
);

-- DropIndex
DROP INDEX "Variant_costumeModelId_sizeValue_key";

-- CreateIndex: a size is unique per model, and every variant has one now.
CREATE UNIQUE INDEX "Variant_costumeModelId_sizeValue_key"
  ON "Variant" ("costumeModelId", "sizeValue");
