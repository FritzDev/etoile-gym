-- Categories become rows admins keep, instead of an enum
-- (docs/DECISIONS.md, 067). The old "category" column, its enum and the
-- trigger below stay until a later release: the live deployment keeps serving
-- the previous release while this one migrates, and that release still writes
-- the old column. The table is called "CostumeCategory" because PostgreSQL
-- keeps the enum type "Category", and a table cannot share a type's name.

-- CreateFunction
CREATE FUNCTION "category_name_key"(text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT lower(public.unaccent($1)) $$;

-- CreateTable
CREATE TABLE "CostumeCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "deactivatedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CostumeCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CostumeCategory_deactivatedAt_idx" ON "CostumeCategory"("deactivatedAt");

-- Written by hand: Prisma cannot declare check constraints or expression
-- indexes. A name has one spelling (NFC, single spaces, none at either end),
-- is never blank, holds at most 50 characters, and is unique ignoring case and
-- accents. A symbol is never blank; the database stops at a length bound that
-- fits the longest emoji sequence, because only the shared Zod schema can tell
-- a single emoji from two.
ALTER TABLE "CostumeCategory" ADD CONSTRAINT "CostumeCategory_name_check" CHECK (
  "name" <> ''
  AND char_length("name") <= 50
  AND "name" IS NFC NORMALIZED
  AND "name" = btrim(regexp_replace("name", '[[:space:]\u00A0\u2007\u202F]+', ' ', 'g'), ' ')
  AND "name" !~ '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]'
);
ALTER TABLE "CostumeCategory" ADD CONSTRAINT "CostumeCategory_symbol_check" CHECK (
  "symbol" <> ''
  AND "symbol" ~ '[^[:space:]]'
  AND char_length("symbol") <= 32
  AND "symbol" IS NFC NORMALIZED
);
CREATE UNIQUE INDEX "CostumeCategory_name_key" ON "CostumeCategory" ("category_name_key"("name"));

-- The categories list's order and cursor (docs/DECISIONS.md, 044 and 048).
CREATE INDEX "CostumeCategory_list_order_idx"
  ON "CostumeCategory" ("sortOrder", "category_name_key"("name"), "id");

-- The three categories the enum held, with their French names and symbols, in
-- the enum's order, plus the one the enum never had. The ids are the ones of
-- src/lib/catalogue/categories.ts, which the seed and the tests use.
-- --- categories:start
INSERT INTO "CostumeCategory" ("id", "name", "symbol", "sortOrder", "updatedAt") VALUES
  ('ca000000-0000-7000-8000-000000000001', 'Bas', '👖', 0, now()),
  ('ca000000-0000-7000-8000-000000000002', 'Hauts', '👕', 1, now()),
  ('ca000000-0000-7000-8000-000000000003', 'Robes & combis', '👗', 2, now()),
  ('ca000000-0000-7000-8000-000000000004', 'Accessoires', '🎀', 3, now());
-- --- categories:end

-- AlterTable
ALTER TABLE "CostumeModel" ADD COLUMN "categoryId" TEXT;

-- --- backfill:start
UPDATE "CostumeModel" SET "categoryId" = CASE "category"::text
  WHEN 'BOTTOM' THEN 'ca000000-0000-7000-8000-000000000001'
  WHEN 'TOP' THEN 'ca000000-0000-7000-8000-000000000002'
  WHEN 'DRESS_JUMPSUIT' THEN 'ca000000-0000-7000-8000-000000000003'
END;
-- --- backfill:end

-- AlterTable
ALTER TABLE "CostumeModel" ALTER COLUMN "categoryId" SET NOT NULL,
  ALTER COLUMN "category" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "CostumeModel_categoryId_idx" ON "CostumeModel"("categoryId");

-- AddForeignKey
ALTER TABLE "CostumeModel" ADD CONSTRAINT "CostumeModel_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "CostumeCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- --- trigger:start
-- The previous release still writes the old column while this one migrates: a
-- trigger keeps its inserts and category updates flowing into "categoryId", so
-- every row holds one key whatever wrote it. The new code never writes the old
-- column, which leaves the key alone. A later release drops the trigger with
-- the column and the enum.
CREATE FUNCTION "costume_model_category_from_legacy"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."category" IS NOT NULL AND (
    TG_OP = 'INSERT' OR OLD."category" IS DISTINCT FROM NEW."category"
  ) THEN
    NEW."categoryId" := CASE NEW."category"::text
      WHEN 'BOTTOM' THEN 'ca000000-0000-7000-8000-000000000001'
      WHEN 'TOP' THEN 'ca000000-0000-7000-8000-000000000002'
      WHEN 'DRESS_JUMPSUIT' THEN 'ca000000-0000-7000-8000-000000000003'
    END;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "CostumeModel_legacy_category"
BEFORE INSERT OR UPDATE OF "category" ON "CostumeModel"
FOR EACH ROW EXECUTE FUNCTION "costume_model_category_from_legacy"();
-- --- trigger:end
