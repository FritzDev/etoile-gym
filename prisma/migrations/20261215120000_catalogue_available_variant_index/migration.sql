-- The coach catalogue lists only models with an active size in stock, offers
-- only in-stock sizes as filters and never reads a sold-out size for the list
-- (docs/DECISIONS.md, 068). This partial index serves the join from a model to
-- its in-stock variants, the size filter and the size options from the index
-- alone; archived and sold-out variants are not in it.
CREATE INDEX "Variant_available_idx"
  ON "Variant" ("costumeModelId", "sizeValue")
  INCLUDE ("sizeType", "availableQty")
  WHERE "archivedAt" IS NULL AND "availableQty" > 0;
