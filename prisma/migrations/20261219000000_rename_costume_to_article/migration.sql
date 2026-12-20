-- The database says « article » like the code (docs/DECISIONS.md, 078).
--
-- The live deployment keeps serving the previous release while this one
-- migrates, and the previous release names the old tables and columns. So the
-- tables are renamed in place (no data moves) and a view under each old name,
-- with the old column names, keeps the previous release reading and writing:
-- selects, inserts, updates, deletes, ON CONFLICT upserts and row locks all go
-- through them. A later release drops the views once the previous release can
-- no longer run.
--
-- The "Variant" table cannot keep its name: a view cannot share a table's
-- name, and the previous release names "Variant" and its "costumeModelId".
-- It becomes "ArticleVariant", and the Prisma model keeps its name, "Variant",
-- through @@map. The migration is one transaction, so no query of the
-- previous release ever sees a half-renamed schema.
--
-- Everything in a table keeps working under its new name: the checks, the
-- unique and partial indexes and the legacy category trigger, which a later
-- release drops with the "category" column. `prisma migrate diff` does not see
-- the hand-written ones, so their names are listed one by one.
--
-- Each RENAME waits for an ACCESS EXCLUSIVE lock on a table the previous
-- release is using, and every new query of that release queues behind the
-- wait. The lock timeout makes a deploy that cannot get the lock fail at once
-- and leave the previous release live. Prisma records the migration as failed,
-- so the retry needs `prisma migrate resolve --rolled-back
-- 20261219000000_rename_costume_to_article` first (docs/DEPLOYMENT.md).

-- --- rename:start
SET LOCAL lock_timeout = '5s';

-- RenameTable
ALTER TABLE "CostumeCategory" RENAME TO "ArticleCategory";
ALTER TABLE "CostumeModel" RENAME TO "ArticleModel";
ALTER TABLE "CostumeModelColour" RENAME TO "ArticleModelColour";
ALTER TABLE "Variant" RENAME TO "ArticleVariant";

-- RenameColumn
ALTER TABLE "ArticleVariant" RENAME COLUMN "costumeModelId" TO "articleModelId";
ALTER TABLE "ArticleModelColour" RENAME COLUMN "costumeModelId" TO "articleModelId";

-- RenameConstraint: primary keys (their indexes follow), foreign keys, checks.
ALTER TABLE "ArticleCategory" RENAME CONSTRAINT "CostumeCategory_pkey" TO "ArticleCategory_pkey";
ALTER TABLE "ArticleCategory" RENAME CONSTRAINT "CostumeCategory_name_check" TO "ArticleCategory_name_check";
ALTER TABLE "ArticleCategory" RENAME CONSTRAINT "CostumeCategory_symbol_check" TO "ArticleCategory_symbol_check";

ALTER TABLE "ArticleModel" RENAME CONSTRAINT "CostumeModel_pkey" TO "ArticleModel_pkey";
ALTER TABLE "ArticleModel" RENAME CONSTRAINT "CostumeModel_name_check" TO "ArticleModel_name_check";
ALTER TABLE "ArticleModel" RENAME CONSTRAINT "CostumeModel_categoryId_fkey" TO "ArticleModel_categoryId_fkey";

ALTER TABLE "ArticleModelColour" RENAME CONSTRAINT "CostumeModelColour_pkey" TO "ArticleModelColour_pkey";
ALTER TABLE "ArticleModelColour" RENAME CONSTRAINT "CostumeModelColour_colourId_fkey" TO "ArticleModelColour_colourId_fkey";
ALTER TABLE "ArticleModelColour" RENAME CONSTRAINT "CostumeModelColour_costumeModelId_fkey" TO "ArticleModelColour_articleModelId_fkey";

ALTER TABLE "ArticleVariant" RENAME CONSTRAINT "Variant_pkey" TO "ArticleVariant_pkey";
ALTER TABLE "ArticleVariant" RENAME CONSTRAINT "Variant_size_check" TO "ArticleVariant_size_check";
ALTER TABLE "ArticleVariant" RENAME CONSTRAINT "Variant_stock_check" TO "ArticleVariant_stock_check";
ALTER TABLE "ArticleVariant" RENAME CONSTRAINT "Variant_costumeModelId_fkey" TO "ArticleVariant_articleModelId_fkey";

-- RenameIndex: the ones no constraint owns.
ALTER INDEX "CostumeCategory_deactivatedAt_idx" RENAME TO "ArticleCategory_deactivatedAt_idx";
ALTER INDEX "CostumeCategory_list_order_idx" RENAME TO "ArticleCategory_list_order_idx";
ALTER INDEX "CostumeCategory_name_key" RENAME TO "ArticleCategory_name_key";

ALTER INDEX "CostumeModel_all_list_idx" RENAME TO "ArticleModel_all_list_idx";
ALTER INDEX "CostumeModel_archived_list_idx" RENAME TO "ArticleModel_archived_list_idx";
ALTER INDEX "CostumeModel_catalogue_idx" RENAME TO "ArticleModel_catalogue_idx";
ALTER INDEX "CostumeModel_categoryId_idx" RENAME TO "ArticleModel_categoryId_idx";

ALTER INDEX "CostumeModelColour_colourId_idx" RENAME TO "ArticleModelColour_colourId_idx";

ALTER INDEX "Variant_available_idx" RENAME TO "ArticleVariant_available_idx";
ALTER INDEX "Variant_costumeModelId_archivedAt_idx" RENAME TO "ArticleVariant_articleModelId_archivedAt_idx";
ALTER INDEX "Variant_costumeModelId_sizeValue_key" RENAME TO "ArticleVariant_articleModelId_sizeValue_key";

-- The legacy category trigger and its function.
ALTER FUNCTION "costume_model_category_from_legacy"() RENAME TO "article_model_category_from_legacy";
ALTER TRIGGER "CostumeModel_legacy_category" ON "ArticleModel" RENAME TO "ArticleModel_legacy_category";

-- PostgreSQL 18 names every NOT NULL constraint after its table and column,
-- and a table rename does not rename them. Earlier versions have none, so this
-- finds whatever exists.
DO $$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT c.conrelid::regclass::text AS table_name,
           c.conname AS old_name,
           replace(
             CASE
               WHEN c.conname LIKE 'CostumeCategory\_%'
                 THEN 'ArticleCategory_' || substr(c.conname, length('CostumeCategory_') + 1)
               WHEN c.conname LIKE 'CostumeModelColour\_%'
                 THEN 'ArticleModelColour_' || substr(c.conname, length('CostumeModelColour_') + 1)
               WHEN c.conname LIKE 'CostumeModel\_%'
                 THEN 'ArticleModel_' || substr(c.conname, length('CostumeModel_') + 1)
               ELSE 'ArticleVariant_' || substr(c.conname, length('Variant_') + 1)
             END,
             'costumeModelId', 'articleModelId'
           ) AS new_name
      FROM pg_constraint c
     WHERE c.contype = 'n'
       AND c.connamespace = current_schema()::regnamespace
       AND c.conrelid IN (
         to_regclass('"ArticleCategory"'), to_regclass('"ArticleModel"'),
         to_regclass('"ArticleModelColour"'), to_regclass('"ArticleVariant"')
       )
  LOOP
    EXECUTE format(
      'ALTER TABLE %s RENAME CONSTRAINT %I TO %I',
      item.table_name, item.old_name, item.new_name
    );
  END LOOP;
END $$;
-- --- rename:end

-- --- views:start
-- The previous release's tables, as updatable views with its column names.
-- Each view selects plain columns of one table, so PostgreSQL rewrites inserts,
-- updates, deletes, upserts and row locks onto the table; the columns the
-- previous release leaves out take the table's own defaults. Nothing new may
-- use them: a later release drops them.
CREATE VIEW "CostumeCategory" AS
SELECT "id", "name", "symbol", "sortOrder", "deactivatedAt", "createdAt", "updatedAt"
FROM "ArticleCategory";

CREATE VIEW "CostumeModel" AS
SELECT "id", "name", "category", "photoKey", "archivedAt", "createdAt", "updatedAt", "categoryId"
FROM "ArticleModel";

CREATE VIEW "CostumeModelColour" AS
SELECT "articleModelId" AS "costumeModelId", "colourId"
FROM "ArticleModelColour";

CREATE VIEW "Variant" AS
SELECT "id", "articleModelId" AS "costumeModelId", "sizeType", "sortOrder", "totalQty",
  "availableQty", "archivedAt", "createdAt", "updatedAt", "sizeValue"
FROM "ArticleVariant";
-- --- views:end
