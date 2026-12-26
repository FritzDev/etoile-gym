// What the basket screen shows about the stock lines it holds. The basket
// itself is on the phone, so the ids must come back to the server to be read:
// nothing here is cached (docs/DECISIONS.md, 021).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  toVariantLabelFromRow,
  variantLabelSelect,
} from "@/lib/catalogue/sizes";

type Client = PrismaClient | Prisma.TransactionClient;

export type BasketAvailabilityLine = {
  variantId: string;
  // False when the variant no longer exists or is archived.
  bookable: boolean;
  availableQty: number;
  // The catalogue's current spelling, so a renamed size is not shown stale.
  articleModelName: string | null;
  label: string | null;
  // The article's photo, which the basket on the phone does not keep.
  photoKey: string | null;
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
      ...variantLabelSelect,
      availableQty: true,
      archivedAt: true,
      articleModel: {
        select: { name: true, photoKey: true, archivedAt: true },
      },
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
        articleModelName: null,
        label: null,
        photoKey: null,
      };
    }
    return {
      variantId,
      bookable:
        variant.archivedAt === null && variant.articleModel.archivedAt === null,
      availableQty: variant.availableQty,
      articleModelName: variant.articleModel.name,
      label: toVariantLabelFromRow(variant),
      photoKey: variant.articleModel.photoKey,
    };
  });
}
