// What the basket screen shows about the stock lines it holds. The basket
// itself is on the phone, so the ids must come back to the server to be read:
// nothing here is cached (docs/DECISIONS.md, 021).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { sortColors } from "@/lib/catalogue/colors";
import { variantLabel } from "@/lib/catalogue/sizes";

type Client = PrismaClient | Prisma.TransactionClient;

export type BasketAvailabilityLine = {
  variantId: string;
  // False when the variant no longer exists or is archived.
  bookable: boolean;
  availableQty: number;
  // The catalogue's current spelling, so a renamed size is not shown stale.
  costumeModelName: string | null;
  label: string | null;
};

export async function readBasketAvailability(
  client: Client,
  variantIds: string[],
): Promise<BasketAvailabilityLine[]> {
  if (variantIds.length === 0) {
    return [];
  }
  const variants = await client.variant.findMany({
    where: { id: { in: variantIds } },
    select: {
      id: true,
      sizeValue: true,
      sizeType: true,
      colors: { select: { color: true } },
      availableQty: true,
      archivedAt: true,
      costumeModel: { select: { name: true, archivedAt: true } },
    },
  });
  const byId = new Map(variants.map((variant) => [variant.id, variant]));

  // One answer per requested id, in the order the basket shows them.
  return variantIds.map((variantId) => {
    const variant = byId.get(variantId);
    if (!variant) {
      return {
        variantId,
        bookable: false,
        availableQty: 0,
        costumeModelName: null,
        label: null,
      };
    }
    return {
      variantId,
      bookable:
        variant.archivedAt === null && variant.costumeModel.archivedAt === null,
      availableQty: variant.availableQty,
      costumeModelName: variant.costumeModel.name,
      label: variantLabel({
        sizeType: variant.sizeType,
        sizeValue: variant.sizeValue,
        colors: sortColors(variant.colors.map(({ color }) => color)),
      }),
    };
  });
}
