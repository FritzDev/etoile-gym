-- A variant's size becomes a value of a fixed list, one list per size type
-- (docs/DECISIONS.md, 035). Nothing is deployed yet: a free-text label cannot
-- be mapped onto the lists, so the costume rows that carry one are dropped
-- here, and the local database is reset and seeded again. The reservations go
-- with their lines: a reservation without lines would still count as stock
-- held and as history, with nothing left to explain it.
-- --- reset:start
DELETE FROM "ReservationLine";
DELETE FROM "Reservation";
DELETE FROM "VariantColor";
DELETE FROM "Variant";
-- --- reset:end

-- DropIndex
DROP INDEX "Variant_costumeModelId_label_key";

-- DropConstraint
ALTER TABLE "Variant" DROP CONSTRAINT "Variant_label_check";

-- DropColumn
ALTER TABLE "Variant" DROP COLUMN "label";

-- AddColumn
ALTER TABLE "Variant" ADD COLUMN "sizeValue" TEXT;

-- Written by hand: Prisma cannot declare check constraints or partial indexes.

-- A COLOR variant has no size value; every other type has one, from its own
-- list. A value from another type is refused. The lists are the ones of
-- src/lib/catalogue/sizes.ts: adding a value there needs this migration too.
ALTER TABLE "Variant" ADD CONSTRAINT "Variant_size_check" CHECK (
  ("sizeType" = 'COLOR' AND "sizeValue" IS NULL)
  OR (
    "sizeType" <> 'COLOR'
    AND "sizeValue" IS NOT NULL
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
  )
);

-- A size is unique per model. A COLOR variant has no value, so several may
-- coexist: their colours are what the code compares.
CREATE UNIQUE INDEX "Variant_costumeModelId_sizeValue_key"
  ON "Variant" ("costumeModelId", "sizeValue")
  WHERE "sizeValue" IS NOT NULL;
