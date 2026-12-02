// The catalogue actions, called directly as anyone on the internet could. Only
// the headers of the request being served are faked: sessions and cookies are
// real.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/manage/catalogue/actions";
import { largestColourCount, startingColourIds } from "@/lib/catalogue/colors";
import { db } from "@/lib/core/db";
import {
  cookieOf,
  createAccount,
  deactivate,
  sendSignIn,
} from "../../../../../tests/support/auth-requests";
import {
  createCostumeModel,
  createVariant,
} from "../../../../../tests/support/costume-records";
import { emptyDatabase } from "../../../../../tests/support/empty-database";

const incoming = vi.hoisted(() => ({ cookie: "" }));
const perRequest = new AsyncLocalStorage<string>();
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: perRequest.getStore() ?? incoming.cookie }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

beforeEach(async () => {
  incoming.cookie = "";
  vi.mocked(refresh).mockClear();
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

let address = 0;
function nextAddress() {
  address += 1;
  return `198.20.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signInAs(email: string, password: string) {
  const response = await sendSignIn(email, password, { ip: nextAddress() });
  return { status: response.status, cookie: cookieOf(response) };
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const { cookie } = await signInAs(user.email, user.password);
  incoming.cookie = cookie;
  return { ...user, cookie };
}

async function catalogueState() {
  return {
    models: await db.costumeModel.findMany({ orderBy: { id: "asc" } }),
    variants: await db.variant.findMany({ orderBy: { id: "asc" } }),
    colors: await db.variantColor.findMany({
      orderBy: [{ variantId: "asc" }, { colourId: "asc" }],
    }),
  };
}

async function targets() {
  const model = await createCostumeModel(db);
  const variant = await createVariant(db, {
    costumeModelId: model.id,
    totalQty: 3,
  });
  const archivedModel = await createCostumeModel(db);
  await db.costumeModel.update({
    where: { id: archivedModel.id },
    data: { archivedAt: new Date() },
  });
  const archivedVariant = await createVariant(db, {
    costumeModelId: model.id,
    sizeType: "LETTER",
    sizeValue: "S",
    totalQty: 1,
  });
  await db.variant.update({
    where: { id: archivedVariant.id },
    data: { archivedAt: new Date() },
  });
  return {
    modelId: model.id,
    variantId: variant.id,
    archivedModelId: archivedModel.id,
    archivedVariantId: archivedVariant.id,
  };
}

type Target = Awaited<ReturnType<typeof targets>>;

// To call them by name with any input.
const everyAction: Record<
  keyof typeof actions,
  (input: unknown) => Promise<{ status: string }>
> = { ...actions };

const requests: Record<
  keyof typeof actions,
  (target: Target) => Promise<{ status: string }>
> = {
  createModel: () =>
    actions.createModel({ name: "Nouveau costume", category: "TOP" }),
  updateModel: ({ modelId }) =>
    actions.updateModel({
      costumeModelId: modelId,
      name: "Nom modifié",
      category: "TOP",
    }),
  archiveModel: ({ modelId }) =>
    actions.archiveModel({ costumeModelId: modelId }),
  restoreModel: ({ archivedModelId }) =>
    actions.restoreModel({ costumeModelId: archivedModelId }),
  createVariant: ({ modelId }) =>
    actions.createVariant({
      costumeModelId: modelId,
      sizeValue: "M",
      sizeType: "LETTER",
      sortOrder: 9,
      totalQty: 2,
      colors: [startingColourIds.RED],
    }),
  updateVariant: ({ variantId }) =>
    actions.updateVariant({
      variantId,
      sizeValue: "CUSTOM",
      sizeType: "CUSTOM",
      sortOrder: 1,
      totalQty: 2,
      previousTotal: 3,
      colors: [startingColourIds.RED, startingColourIds.BLUE],
    }),
  archiveVariant: ({ variantId }) => actions.archiveVariant({ variantId }),
  restoreVariant: ({ archivedVariantId }) =>
    actions.restoreVariant({ variantId: archivedVariantId }),
};

describe("who may call the catalogue actions", () => {
  const callers: [string, string, () => Promise<unknown>][] = [
    ["a visitor", "signed-out", async () => {}],
    ["a coach", "forbidden", () => signedIn("COACH")],
    [
      "a deactivated admin",
      "signed-out",
      async () => deactivate((await signedIn("ADMIN")).id),
    ],
    [
      "a demoted admin",
      "forbidden",
      async () => {
        const { id } = await signedIn("ADMIN");
        await db.user.update({ where: { id }, data: { role: "COACH" } });
      },
    ],
    [
      "an admin whose session has ended",
      "signed-out",
      async () => {
        await signedIn("ADMIN");
        await db.session.deleteMany();
      },
    ],
    [
      "a forged cookie",
      "signed-out",
      async () => {
        await signedIn("ADMIN");
        const { token } = await db.session.findFirstOrThrow();
        incoming.cookie = `better-auth.session_token=${token}.${"A".repeat(43)}=`;
      },
    ],
  ];

  test("the list below names every action", () => {
    expect(Object.keys(requests).sort()).toEqual(Object.keys(actions).sort());
  });

  describe.each(callers)("%s", (_caller, refusal, become) => {
    test("is refused every action, and nothing changes", async () => {
      await createAccount({ role: "ADMIN" });
      const target = await targets();
      await become();

      for (const [name, send] of Object.entries(requests)) {
        const before = await catalogueState();

        const result = await send(target);

        expect(result, name).toEqual({ status: refusal });
        expect(await catalogueState(), name).toEqual(before);
        expect(refresh, name).not.toHaveBeenCalled();
      }
    }, 30_000);
  });
});

describe("invalid input from an admin", () => {
  test.each(Object.keys(actions) as (keyof typeof actions)[])(
    "%s changes nothing when its input makes no sense",
    async (name) => {
      await signedIn("ADMIN");
      await targets();
      const before = await catalogueState();

      for (const input of [undefined, null, "text", [], {}, { name: " " }]) {
        const result = await everyAction[name](input);

        expect(["invalid", "invalid-fields"]).toContain(result.status);
      }
      expect(await catalogueState()).toEqual(before);
    },
  );

  test("the forms show the first message of each field", async () => {
    await signedIn("ADMIN");

    expect(await actions.createModel({ name: " ", category: "HAT" })).toEqual({
      status: "invalid-fields",
      errors: {
        name: "Saisissez un nom.",
        category: "Choisissez une catégorie.",
      },
    });
    expect(
      await actions.createVariant({
        costumeModelId: randomUUID(),
        sizeValue: " ",
        sizeType: "HAT",
        sortOrder: "",
        totalQty: -1,
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: {
        sizeType: "Choisissez un type de taille.",
        sortOrder: "Saisissez un ordre.",
        totalQty: "La quantité ne peut pas être négative.",
      },
    });
  });
});

describe("admin actions", () => {
  test.each(Object.entries(requests))(
    "%s works for an admin and refreshes the screen",
    async (_name, send) => {
      await signedIn("ADMIN");
      const target = await targets();

      const result = await send(target);

      expect(result.status).not.toBe("signed-out");
      expect(result.status).not.toBe("forbidden");
      expect(result.status).not.toBe("invalid");
      expect(result.status).not.toBe("invalid-fields");
      expect(result.status).not.toBe("failed");
      expect(refresh).toHaveBeenCalledOnce();
    },
  );

  test("a request the form cannot place gets a generic refusal", async () => {
    await signedIn("ADMIN");

    expect(await actions.createModel(undefined)).toEqual({ status: "invalid" });
    expect(
      await actions.createVariant({
        costumeModelId: "not-a-uuid",
        sizeValue: "S",
        sizeType: "LETTER",
        sortOrder: 0,
        totalQty: 1,
      }),
    ).toEqual({ status: "invalid" });
  });

  test("a new size on an archived costume is refused", async () => {
    await signedIn("ADMIN");
    const model = await createCostumeModel(db);
    await db.costumeModel.update({
      where: { id: model.id },
      data: { archivedAt: new Date() },
    });

    expect(
      await actions.createVariant({
        costumeModelId: model.id,
        sizeValue: "M",
        sizeType: "LETTER",
        sortOrder: 0,
        totalQty: 1,
      }),
    ).toEqual({ status: "model-archived" });
    expect(
      await db.variant.count({ where: { costumeModelId: model.id } }),
    ).toBe(0);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a new costume and a new size take the lists' values", async () => {
    await signedIn("ADMIN");

    const model = await actions.createModel({
      name: "  Tutus\u200B rouges ",
      category: "BOTTOM",
    });
    if (model.status !== "created") {
      throw new Error(model.status);
    }
    const variant = await actions.createVariant({
      costumeModelId: model.costumeModelId,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: "0",
      totalQty: "5",
    });

    if (variant.status !== "created") {
      throw new Error(variant.status);
    }
    expect(
      await db.costumeModel.findUniqueOrThrow({
        where: { id: model.costumeModelId },
      }),
    ).toMatchObject({ name: "Tutus rouges" });
    expect(
      await db.variant.findUniqueOrThrow({ where: { id: variant.variantId } }),
    ).toMatchObject({ sizeValue: "7", totalQty: 5, availableQty: 5 });
  });

  test("a variant keeps its colours, and a colour variant needs one", async () => {
    await signedIn("ADMIN");
    const model = await createCostumeModel(db);

    expect(
      await actions.createVariant({
        costumeModelId: model.id,
        sizeValue: null,
        sizeType: "COLOR",
        sortOrder: 0,
        totalQty: 1,
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: { colors: "Choisissez au moins une couleur." },
    });

    expect(
      await actions.createVariant({
        costumeModelId: model.id,
        sizeValue: null,
        sizeType: "COLOR",
        sortOrder: 0,
        totalQty: 1,
        colors: [
          startingColourIds.BLUE,
          startingColourIds.RED,
          startingColourIds.BLUE,
        ],
      }),
    ).toMatchObject({ status: "created" });

    const stored = await db.variant.findFirstOrThrow({
      where: { costumeModelId: model.id },
      include: { colors: true },
    });
    expect(stored.colors.map(({ colourId }) => colourId).sort()).toEqual(
      [startingColourIds.BLUE, startingColourIds.RED].sort(),
    );

    expect(
      await actions.createVariant({
        costumeModelId: model.id,
        sizeValue: "CUSTOM",
        sizeType: "CUSTOM",
        sortOrder: 1,
        totalQty: 1,
        colors: [randomUUID()],
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: {
        colors: "Cette couleur n’est plus proposée. Rechargez la page.",
      },
    });

    // An edit replaces the colours rather than adding to them.
    expect(
      await actions.updateVariant({
        variantId: stored.id,
        sizeValue: null,
        sizeType: "COLOR",
        sortOrder: 0,
        totalQty: 1,
        previousTotal: 1,
        colors: [startingColourIds.GREEN],
      }),
    ).toEqual({ status: "updated" });
    expect(
      await db.variantColor.findMany({ where: { variantId: stored.id } }),
    ).toEqual([{ variantId: stored.id, colourId: startingColourIds.GREEN }]);

    // A request that names no colours is refused, not taken as "none": an
    // update replaces them, so writing [] would delete what is stored.
    expect(
      await actions.updateVariant({
        variantId: stored.id,
        sizeValue: null,
        sizeType: "COLOR",
        sortOrder: 0,
        totalQty: 1,
        previousTotal: 1,
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: { colors: "Choisissez une couleur de la liste." },
    });
    expect(
      await db.variantColor.findMany({ where: { variantId: stored.id } }),
    ).toEqual([{ variantId: stored.id, colourId: startingColourIds.GREEN }]);
  });

  test("a deactivated colour stays on its variant, can be removed, and cannot be added", async () => {
    await signedIn("ADMIN");
    const model = await createCostumeModel(db);
    const variant = await createVariant(db, {
      costumeModelId: model.id,
      sizeType: "LETTER",
      sizeValue: "S",
      totalQty: 3,
      colors: ["RED"],
    });
    await db.colour.update({
      where: { id: startingColourIds.RED },
      data: { deactivatedAt: new Date() },
    });

    // A new variant cannot take it.
    expect(
      await actions.createVariant({
        costumeModelId: model.id,
        sizeValue: "M",
        sizeType: "LETTER",
        sortOrder: 1,
        totalQty: 1,
        colors: [startingColourIds.RED],
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: {
        colors: "Cette couleur n’est plus proposée. Rechargez la page.",
      },
    });

    // The variant that has it keeps it, then drops it.
    expect(
      await actions.updateVariant({
        variantId: variant.id,
        sizeValue: "S",
        sizeType: "LETTER",
        sortOrder: 0,
        totalQty: 3,
        previousTotal: 3,
        colors: [startingColourIds.RED],
      }),
    ).toEqual({ status: "updated" });
    expect(
      await actions.updateVariant({
        variantId: variant.id,
        sizeValue: "S",
        sizeType: "LETTER",
        sortOrder: 0,
        totalQty: 3,
        previousTotal: 3,
        colors: [],
      }),
    ).toEqual({ status: "updated" });
    expect(
      await db.variantColor.count({ where: { variantId: variant.id } }),
    ).toBe(0);
  });

  test("refuses more colours than a variant's label can hold", async () => {
    await signedIn("ADMIN");
    const model = await createCostumeModel(db);

    expect(
      await actions.createVariant({
        costumeModelId: model.id,
        sizeValue: null,
        sizeType: "COLOR",
        sortOrder: 0,
        totalQty: 1,
        colors: Array.from({ length: largestColourCount + 1 }, () =>
          randomUUID(),
        ),
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: {
        colors: `Une taille ne peut pas porter plus de ${largestColourCount} couleurs.`,
      },
    });
    expect(
      await db.variant.count({ where: { costumeModelId: model.id } }),
    ).toBe(0);
  });

  test("a quantity edit keeps a reservation made since the form was opened", async () => {
    await signedIn("ADMIN");
    const variant = await createVariant(db, {
      totalQty: 5,
      availableQty: 5,
    });
    await db.variant.update({
      where: { id: variant.id },
      data: { availableQty: 3 },
    });

    const result = await actions.updateVariant({
      variantId: variant.id,
      sizeValue: variant.sizeValue,
      sizeType: variant.sizeType,
      sortOrder: variant.sortOrder,
      totalQty: 7,
      previousTotal: 5,
      colors: [],
    });

    expect(result).toEqual({ status: "updated" });
    expect(
      await db.variant.findUniqueOrThrow({ where: { id: variant.id } }),
    ).toMatchObject({ totalQty: 7, availableQty: 5 });
  });

  test("a quantity edit that would take reserved stock is refused", async () => {
    await signedIn("ADMIN");
    const variant = await createVariant(db, {
      totalQty: 5,
      availableQty: 2,
    });

    expect(
      await actions.updateVariant({
        variantId: variant.id,
        sizeValue: variant.sizeValue,
        sizeType: variant.sizeType,
        sortOrder: variant.sortOrder,
        totalQty: 2,
        previousTotal: 5,
        colors: [],
      }),
    ).toEqual({ status: "not-enough-available", outQty: 3 });
  });

  test("an archived size is answered with the variant to restore", async () => {
    await signedIn("ADMIN");
    const model = await createCostumeModel(db);
    const archived = await createVariant(db, {
      costumeModelId: model.id,
      sizeType: "LETTER",
      sizeValue: "S",
    });
    await db.variant.update({
      where: { id: archived.id },
      data: { archivedAt: new Date() },
    });

    expect(
      await actions.createVariant({
        costumeModelId: model.id,
        sizeValue: "S",
        sizeType: "LETTER",
        sortOrder: 0,
        totalQty: 1,
      }),
    ).toEqual({
      status: "size-taken",
      archived: true,
      variantId: archived.id,
      label: "S",
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("archiving twice and restoring twice answer what is true", async () => {
    await signedIn("ADMIN");
    const model = await createCostumeModel(db);
    const variant = await createVariant(db, { costumeModelId: model.id });

    expect(await actions.archiveModel({ costumeModelId: model.id })).toEqual({
      status: "archived",
    });
    expect(await actions.archiveModel({ costumeModelId: model.id })).toEqual({
      status: "already-archived",
    });
    expect(await actions.restoreModel({ costumeModelId: model.id })).toEqual({
      status: "restored",
    });
    expect(await actions.restoreModel({ costumeModelId: model.id })).toEqual({
      status: "already-active",
    });
    expect(await actions.archiveVariant({ variantId: variant.id })).toEqual({
      status: "archived",
    });
    expect(await actions.archiveVariant({ variantId: variant.id })).toEqual({
      status: "already-archived",
    });
    expect(await actions.restoreVariant({ variantId: variant.id })).toEqual({
      status: "restored",
    });
    expect(await actions.restoreVariant({ variantId: variant.id })).toEqual({
      status: "already-active",
    });
    expect(refresh).toHaveBeenCalledTimes(8);
  });

  test("an unknown costume or size is reported", async () => {
    await signedIn("ADMIN");

    expect(
      await actions.updateModel({
        costumeModelId: randomUUID(),
        name: "Inconnu",
        category: "TOP",
      }),
    ).toEqual({ status: "not-found" });
    expect(
      await actions.updateVariant({
        variantId: randomUUID(),
        sizeValue: "CUSTOM",
        sizeType: "CUSTOM",
        sortOrder: 0,
        totalQty: 1,
        previousTotal: 1,
        colors: [],
      }),
    ).toEqual({ status: "not-found" });
    expect(
      await actions.createVariant({
        costumeModelId: randomUUID(),
        sizeValue: "CUSTOM",
        sizeType: "CUSTOM",
        sortOrder: 0,
        totalQty: 1,
      }),
    ).toEqual({ status: "model-not-found" });
  });
});
