import { describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { readBasketAvailability } from "@/lib/basket/basket-availability";

function fakeClient(
  variants: {
    id: string;
    sizeValue: string;
    sizeType: "AGE" | "ONE_SIZE";
    availableQty: number;
    archivedAt: Date | null;
    costumeModel: { name: string; archivedAt: Date | null };
  }[],
) {
  return {
    variant: { findMany: async () => variants },
  } as unknown as PrismaClient;
}

describe("readBasketAvailability", () => {
  test("derives each label, and says what cannot be booked", async () => {
    const client = fakeClient([
      {
        id: "one",
        sizeValue: "7",
        sizeType: "AGE",
        availableQty: 3,
        archivedAt: null,
        costumeModel: { name: "Tutus", archivedAt: null },
      },
      {
        id: "two",
        sizeValue: "CHILD",
        sizeType: "ONE_SIZE",
        availableQty: 0,
        archivedAt: new Date(),
        costumeModel: { name: "Paréos", archivedAt: null },
      },
    ]);

    expect(
      await readBasketAvailability(client, ["one", "two", "gone"]),
    ).toEqual([
      {
        variantId: "one",
        bookable: true,
        availableQty: 3,
        costumeModelName: "Tutus",
        label: "7 ans",
      },
      {
        variantId: "two",
        bookable: false,
        availableQty: 0,
        costumeModelName: "Paréos",
        label: "TU enfant",
      },
      {
        variantId: "gone",
        bookable: false,
        availableQty: 0,
        costumeModelName: null,
        label: null,
      },
    ]);
  });

  test("an empty basket reads nothing", async () => {
    expect(await readBasketAvailability(fakeClient([]), [])).toEqual([]);
  });
});
