// The one error path that a database race can produce, without a database: the
// fake client fails the transaction with what the real one would throw.
import { describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { addVariant, updateVariant } from "@/lib/catalogue/catalogue";

const costumeModelId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";
const variantId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f";

type Holder = { id: string; label: string; archivedAt: Date | null };

function failingClient(error: unknown, holders: Holder[] = []) {
  return {
    $transaction: async () => {
      throw error;
    },
    $queryRaw: async () => holders,
    variant: {
      findUnique: async () => ({ costumeModelId }),
    },
  } as unknown as PrismaClient;
}

const variant = {
  label: "S",
  sizeType: "LETTER" as const,
  sortOrder: 0,
  totalQty: 1,
  colors: [],
};

const holder = { id: variantId, label: "S", archivedAt: null };

describe("a label the unique index refused", () => {
  test.each([
    ["finds the variant that took it", [holder], variantId],
    ["finds none left and answers the typed label", [], null],
  ])("adding a variant %s", async (_name, holders, expectedId) => {
    const client = failingClient({ code: "P2002" }, holders);

    expect(
      await addVariant(client, { costumeModelId, ...variant }),
    ).toMatchObject({
      status: "label-taken",
      archived: false,
      variantId: expectedId,
      label: "S",
    });
  });

  test.each([
    ["finds the variant that took it", [holder], variantId],
    ["finds none left and answers the typed label", [], null],
  ])("renaming a variant %s", async (_name, holders, expectedId) => {
    const client = failingClient({ code: "P2002" }, holders);

    expect(
      await updateVariant(client, {
        variantId,
        ...variant,
        previousTotal: 1,
      }),
    ).toMatchObject({
      status: "label-taken",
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
