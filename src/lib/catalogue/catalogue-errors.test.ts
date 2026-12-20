// The one error path that a database race can produce, without a database: the
// fake client fails the transaction with what the real one would throw.
import { describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { addVariant, updateVariant } from "@/lib/catalogue/catalogue";

const articleModelId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e";
const variantId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5f";

type Holder = {
  id: string;
  sizeValue: string;
  sizeType: "LETTER";
  archivedAt: Date | null;
};

const colourId = "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d60";

function failingClient(
  error: unknown,
  holders: Holder[] = [],
  variantColourId: string | null = null,
) {
  return {
    $transaction: async () => {
      throw error;
    },
    variant: {
      findUnique: async () => ({ articleModelId, colourId: variantColourId }),
      findFirst: async () => holders[0] ?? null,
    },
    colour: {
      findUnique: async () => ({ name: "Rouge" }),
    },
  } as unknown as PrismaClient;
}

const variant = {
  sizeValue: "S",
  sizeType: "LETTER" as const,
  sortOrder: 0,
  totalQty: 1,
};

const holder: Holder = {
  id: variantId,
  sizeValue: "S",
  sizeType: "LETTER",
  archivedAt: null,
};

describe("a size the unique index refused", () => {
  test.each([
    ["finds the variant that took it", [holder], variantId],
    ["finds none left and derives the label", [], null],
  ])("adding a variant %s", async (_name, holders, expectedId) => {
    const client = failingClient({ code: "P2002" }, holders);

    expect(
      await addVariant(client, { articleModelId, ...variant }),
    ).toMatchObject({
      status: "size-taken",
      archived: false,
      variantId: expectedId,
      label: "S",
    });
  });

  test.each([
    ["finds the variant that took it", [holder], variantId],
    ["finds none left and derives the label", [], null],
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

describe("a size refused when its holder cannot be read again", () => {
  const ageVariant = { ...variant, sizeValue: "10", sizeType: "AGE" as const };

  test("adding a colourless variant derives its label, not the stored value", async () => {
    const client = failingClient({ code: "P2002" });

    expect(
      await addVariant(client, { articleModelId, ...ageVariant }),
    ).toMatchObject({ status: "size-taken", variantId: null, label: "10 ans" });
  });

  test("renaming a colourless variant derives its label, not the stored value", async () => {
    const client = failingClient({ code: "P2002" });

    expect(
      await updateVariant(client, {
        variantId,
        ...ageVariant,
        previousTotal: 1,
      }),
    ).toMatchObject({ status: "size-taken", variantId: null, label: "10 ans" });
  });

  test("adding a variant names its size and colour", async () => {
    const client = failingClient({ code: "P2002" });

    expect(
      await addVariant(client, { articleModelId, ...variant, colourId }),
    ).toMatchObject({
      status: "size-taken",
      variantId: null,
      label: "S · Rouge",
    });
  });

  test("renaming a variant keeps its colour in the label", async () => {
    const client = failingClient({ code: "P2002" }, [], colourId);

    expect(
      await updateVariant(client, {
        variantId,
        ...variant,
        previousTotal: 1,
      }),
    ).toMatchObject({
      status: "size-taken",
      variantId: null,
      label: "S · Rouge",
    });
  });
});

describe("any other database failure", () => {
  test("is thrown again when adding a variant", async () => {
    await expect(
      addVariant(failingClient("not a known error"), {
        articleModelId,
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
