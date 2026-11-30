-- CreateEnum
CREATE TYPE "Category" AS ENUM ('BOTTOM', 'TOP', 'DRESS_JUMPSUIT');

-- CreateEnum
CREATE TYPE "SizeType" AS ENUM ('AGE', 'LETTER', 'NUMBER', 'ONE_SIZE', 'CUSTOM', 'COLOR');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('RESERVED', 'CHECKED_OUT', 'RETURNED', 'CANCELLED');

-- CreateTable
CREATE TABLE "CostumeModel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "Category" NOT NULL,
    "photoKey" TEXT,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CostumeModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Variant" (
    "id" TEXT NOT NULL,
    "costumeModelId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sizeType" "SizeType" NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "totalQty" INTEGER NOT NULL,
    "availableQty" INTEGER NOT NULL,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Variant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingWindow" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "opensAt" TIMESTAMPTZ(3) NOT NULL,
    "closesAt" TIMESTAMPTZ(3) NOT NULL,
    "closedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BookingWindow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "teamName" TEXT NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "submissionId" UUID NOT NULL,
    "confirmationResult" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedOutAt" TIMESTAMPTZ(3),
    "checkedOutById" TEXT,
    "returnedAt" TIMESTAMPTZ(3),
    "returnedById" TEXT,
    "cancelledAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReservationLine" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "returnedQty" INTEGER,
    "removedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ReservationLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reservation_status_createdAt_idx" ON "Reservation"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_coachId_submissionId_key" ON "Reservation"("coachId", "submissionId");

-- CreateIndex
CREATE INDEX "ReservationLine_variantId_idx" ON "ReservationLine"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "ReservationLine_reservationId_variantId_key" ON "ReservationLine"("reservationId", "variantId");

-- AddForeignKey
ALTER TABLE "Variant" ADD CONSTRAINT "Variant_costumeModelId_fkey" FOREIGN KEY ("costumeModelId") REFERENCES "CostumeModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_checkedOutById_fkey" FOREIGN KEY ("checkedOutById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_returnedById_fkey" FOREIGN KEY ("returnedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationLine" ADD CONSTRAINT "ReservationLine_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationLine" ADD CONSTRAINT "ReservationLine_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Written by hand: Prisma cannot declare check constraints or expression indexes.

-- Stock rule 1. One variant can never be booked beyond what the club owns.
ALTER TABLE "Variant" ADD CONSTRAINT "Variant_stock_check"
  CHECK ("availableQty" >= 0 AND "availableQty" <= "totalQty");

-- A name is never empty or only spaces, no-break spaces included.
ALTER TABLE "CostumeModel" ADD CONSTRAINT "CostumeModel_name_check"
  CHECK ("name" ~ '[^[:space:]\u00A0\u2007\u202F]');
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_teamName_check"
  CHECK ("teamName" ~ '[^[:space:]\u00A0\u2007\u202F]');

-- A label has one spelling: composed accents, single spaces, none at either end.
-- So case, spacing or the way an accent is typed cannot make a second label.
-- Zero-width characters and look-alike letters still can. Zero-width ones also
-- pass the name checks: the code that writes must remove invisible characters.
ALTER TABLE "Variant" ADD CONSTRAINT "Variant_label_check" CHECK (
  "label" <> ''
  AND "label" IS NFC NORMALIZED
  AND "label" = btrim(regexp_replace("label", '[[:space:]\u00A0\u2007\u202F]+', ' ', 'g'), ' ')
);
CREATE UNIQUE INDEX "Variant_costumeModelId_label_key"
  ON "Variant" ("costumeModelId", lower("label"));

-- One booking window, which closes after it opens.
ALTER TABLE "BookingWindow" ADD CONSTRAINT "BookingWindow_single_row_check"
  CHECK ("id" = 1);
ALTER TABLE "BookingWindow" ADD CONSTRAINT "BookingWindow_period_check"
  CHECK ("closesAt" > "opensAt");

ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_confirmationResult_check"
  CHECK (jsonb_typeof("confirmationResult") = 'object');

-- Each status has its own dates. A status added later is refused until listed.
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_status_dates_check" CHECK (
  CASE "status"
    WHEN 'RESERVED' THEN
      num_nonnulls("checkedOutAt", "checkedOutById", "returnedAt", "returnedById", "cancelledAt") = 0
    WHEN 'CHECKED_OUT' THEN
      num_nonnulls("checkedOutAt", "checkedOutById") = 2
      AND num_nonnulls("returnedAt", "returnedById", "cancelledAt") = 0
    WHEN 'RETURNED' THEN
      num_nonnulls("checkedOutAt", "checkedOutById", "returnedAt", "returnedById") = 4
      AND "cancelledAt" IS NULL
    WHEN 'CANCELLED' THEN
      "cancelledAt" IS NOT NULL
      AND num_nonnulls("checkedOutAt", "checkedOutById", "returnedAt", "returnedById") = 0
    ELSE FALSE
  END
);

ALTER TABLE "ReservationLine" ADD CONSTRAINT "ReservationLine_quantity_check"
  CHECK ("quantity" > 0);
ALTER TABLE "ReservationLine" ADD CONSTRAINT "ReservationLine_returnedQty_check"
  CHECK ("returnedQty" IS NULL OR ("returnedQty" >= 0 AND "returnedQty" <= "quantity"));
-- A removed line never went out, so nothing of it comes back.
ALTER TABLE "ReservationLine" ADD CONSTRAINT "ReservationLine_removed_not_returned_check"
  CHECK ("removedAt" IS NULL OR "returnedQty" IS NULL);
