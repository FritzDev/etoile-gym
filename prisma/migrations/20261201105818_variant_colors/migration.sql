-- CreateEnum
CREATE TYPE "Color" AS ENUM ('BLACK', 'WHITE', 'GREY', 'SILVER', 'GOLD', 'BEIGE', 'BROWN', 'RED', 'PINK', 'ORANGE', 'YELLOW', 'GREEN', 'KHAKI', 'BLUE', 'NAVY', 'PURPLE', 'MULTICOLOUR');

-- CreateTable
CREATE TABLE "VariantColor" (
    "variantId" TEXT NOT NULL,
    "color" "Color" NOT NULL,

    CONSTRAINT "VariantColor_pkey" PRIMARY KEY ("variantId","color")
);

-- AddForeignKey
ALTER TABLE "VariantColor" ADD CONSTRAINT "VariantColor_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
