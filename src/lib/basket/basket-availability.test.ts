import { describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { readBasketAvailability } from "@/lib/basket/basket-availability";

const colour = (id: string, name: string, sortOrder: number) => ({
  colour: {
    id,
    name,
    hex: "#000000",
    sortOrder,
    deactivatedAt: null,
  },
});

function fakeClient(
  variants: {
    id: string;
    sizeValue: string | null;
    sizeType: "AGE" | "COLOR";
    colors: { colour: ReturnType<typeof colour>["colour"] }[];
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
        colors: [],
        availableQty: 3,
        archivedAt: null,
        costumeModel: { name: "Tutus", archivedAt: null },
      },
      {
        id: "two",
        sizeValue: null,
        sizeType: "COLOR",
        colors: [colour("navy", "Bleu marine", 14), colour("red", "Rouge", 7)],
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
        label: "Rouge, Bleu marine",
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
