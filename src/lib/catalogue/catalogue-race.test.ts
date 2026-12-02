// The unique-violation fallback of the variant writes, without a database: a
// COLOUR variant has no size index, so its violation is not the size's.
import { describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { addVariant } from "@/lib/catalogue/catalogue";

describe("a unique violation on a colour variant", () => {
  test("is rethrown instead of blaming a size it does not have", async () => {
    const error = Object.assign(new Error("unique"), { code: "P2002" });
    const client = {
      $transaction: () => Promise.reject(error),
      variant: { findFirst: async () => null },
    } as unknown as PrismaClient;

    await expect(
      addVariant(client, {
        costumeModelId: "01970000-0000-7000-8000-000000000001",
        sizeValue: null,
        sizeType: "COLOR",
        sortOrder: 0,
        totalQty: 1,
        colors: ["RED"],
      }),
    ).rejects.toBe(error);
  });
});
