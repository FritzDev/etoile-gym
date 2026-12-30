-- Drops the legacy category of the release before the categories table
-- (docs/DECISIONS.md, 067 and 085): the trigger, its function, the column and
-- its enum type. "categoryId" holds the category of every article, so no
-- category is lost. The release still serving neither reads nor returns the
-- column (docs/DECISIONS.md, 083).
--
-- Dropping the trigger and the column waits for an ACCESS EXCLUSIVE lock on a
-- table that release is using. The lock timeout makes a deploy that cannot get
-- it fail at once and leave the release live. Prisma records the migration as
-- failed, so the retry needs `prisma migrate resolve --rolled-back
-- 20261230000000_drop_legacy_category` first (docs/DEPLOYMENT.md).
SET LOCAL lock_timeout = '5s';

-- Written by hand: `prisma migrate diff` does not see triggers or functions.
DROP TRIGGER "ArticleModel_legacy_category" ON "ArticleModel";
DROP FUNCTION "article_model_category_from_legacy"();

-- AlterTable
ALTER TABLE "ArticleModel" DROP COLUMN "category";

-- DropEnum
DROP TYPE "Category";
