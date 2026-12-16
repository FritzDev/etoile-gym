-- A costume may have no size (size type NONE), and an age size may be a range
-- (docs/DECISIONS.md, 072). Additive: the release before it keeps working on
-- every row it can have written.
ALTER TYPE "SizeType" ADD VALUE 'NONE';

-- The type is compared as text: PostgreSQL refuses to use an enum value in the
-- transaction that adds it. The lists are the ones of
-- src/lib/catalogue/sizes.ts.
ALTER TABLE "Variant" DROP CONSTRAINT "Variant_size_check";

ALTER TABLE "Variant" ADD CONSTRAINT "Variant_size_check" CHECK (
  "sizeValue" IS NOT NULL
  AND CASE "sizeType"::text
    WHEN 'AGE' THEN "sizeValue" IN (
      '2', '3', '4', '5', '6', '7', '8', '8-10', '9', '10', '10-11', '10-12',
      '11', '11-12', '12', '12-13', '13', '13-14', '14', '15', '16'
    )
    WHEN 'LETTER' THEN "sizeValue" IN (
      'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'
    )
    WHEN 'NUMBER' THEN "sizeValue" IN (
      '32', '34', '36', '38', '40', '42', '44', '46', '48', '50'
    )
    WHEN 'ONE_SIZE' THEN "sizeValue" IN ('ADULT', 'CHILD')
    WHEN 'CUSTOM' THEN "sizeValue" = 'CUSTOM'
    WHEN 'NONE' THEN "sizeValue" = 'NONE'
    ELSE FALSE
  END
);

-- A size's default order is its position in its list, and the ranges move
-- every age from 9 up. An order still at the old position follows; one an admin
-- typed is kept.
-- --- reorder:start
UPDATE "Variant" SET "sortOrder" = moved."new"
FROM (VALUES
  ('9', 7, 8), ('10', 8, 9), ('11', 9, 12), ('12', 10, 14),
  ('13', 11, 16), ('14', 12, 18), ('15', 13, 19), ('16', 14, 20)
) AS moved("value", "old", "new")
WHERE "Variant"."sizeType"::text = 'AGE'
  AND "Variant"."sizeValue" = moved."value"
  AND "Variant"."sortOrder" = moved."old";
-- --- reorder:end
