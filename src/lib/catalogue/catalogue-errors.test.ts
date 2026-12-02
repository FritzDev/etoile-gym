// The one error path that a database race can produce, without a database: the
// fake client fails the transaction with what the real one would throw.
import { describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { addVariant, updateVariant } from "@/lib/catalogue/catalogue";

const costumeModelId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";
const variantId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f";

type Holder = {
  id: string;
  sizeValue: string | null;
  sizeType: "LETTER";
  archivedAt: Date | null;
  colors: never[];
};

function failingClient(error: unknown, holders: Holder[] = []) {
  return {
    $transaction: async () => {
      throw error;
    },
    variant: {
      findUnique: async () => ({ costumeModelId }),
      findFirst: async () => holders[0] ?? null,
    },
  } as unknown as PrismaClient;
}

const variant = {
  sizeValue: "S",
  sizeType: "LETTER" as const,
  sortOrder: 0,
  totalQty: 1,
  colors: [],
};

const holder: Holder = {
  id: variantId,
  sizeValue: "S",
  sizeType: "LETTER",
  archivedAt: null,
  colors: [],
};

describe("a size the unique index refused", () => {
  test.each([
    ["finds the variant that took it", [holder], variantId],
    ["finds none left and answers the typed value", [], null],
  ])("adding a variant %s", async (_name, holders, expectedId) => {
    const client = failingClient({ code: "P2002" }, holders);

    expect(
      await addVariant(client, { costumeModelId, ...variant }),
    ).toMatchObject({
      status: "size-taken",
      archived: false,
      variantId: expectedId,
      label: "S",
    });
  });

  test.each([
    ["finds the variant that took it", [holder], variantId],
    ["finds none left and answers the typed value", [], null],
  ])("renaming a variant %s", async (_name, holders, expectedId) => {
    const client = failingClient({ code: "P2002" }, holders);

    expect(
      await updateVariant(client, {
        variantId,
        ...variant,
        previousTotal: 1,
      }),
    ).toMatchObject({
      status: "size-taken",
      archived: false,
      variantId: expectedId,
      label: "S",
    });
  });
});

describe("any other database failure", () => {
  test("is thrown again when adding a variant", async () => {
    await expect(
      addVariant(failingClient("not a known error"), {
        costumeModelId,
        ...variant,
      }),
    ).rejects.toBe("not a known error");
  });

  test("is thrown again when renaming a variant", async () => {
    await expect(
      updateVariant(failingClient(new Error("boom")), {
        variantId,
        ...variant,
        previousTotal: 1,
      }),
    ).rejects.toThrow("boom");
  });
});
