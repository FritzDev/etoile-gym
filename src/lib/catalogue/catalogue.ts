// The rules for managing the costume catalogue (docs/DECISIONS.md, 012 and
// 028; "Stock rules" in docs/TECHNICAL_PLAN.md). Server only. The Server
// Actions check the session, the role and validate the input before calling
// these functions.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { Category, SizeType } from "@/generated/prisma/enums";
import {
  type ColourRef,
  sameColours,
  sortColours,
} from "@/lib/catalogue/colors";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";
import {
  compareVariantOrder,
  toColourRefs,
  toVariantLabel,
  variantLabelSelect,
} from "@/lib/catalogue/sizes";

type Client = PrismaClient | Prisma.TransactionClient;

export type ModelSummary = {
  id: string;
  name: string;
  category: Category;
  archived: boolean;
};

export type VariantSummary = {
  id: string;
  // The stored value of the fixed list of its type, null for a colour variant.
  sizeValue: string | null;
  sizeType: SizeType;
  // The French label derived from the value or the colours' current names.
  label: string;
  sortOrder: number;
  colors: ColourRef[];
  totalQty: number;
  availableQty: number;
  // What is reserved or checked out: total minus available.
  outQty: number;
  archived: boolean;
};

export type ModelDetails = ModelSummary & { variants: VariantSummary[] };

const modelFields = {
  id: true,
  name: true,
  category: true,
  archivedAt: true,
} satisfies Prisma.CostumeModelSelect;

const variantFields = {
  id: true,
  ...variantLabelSelect,
  sortOrder: true,
  totalQty: true,
  availableQty: true,
  archivedAt: true,
} satisfies Prisma.VariantSelect;

type StoredModel = Prisma.CostumeModelGetPayload<{
  select: typeof modelFields;
}>;
type StoredVariant = Prisma.VariantGetPayload<{ select: typeof variantFields }>;

function toModel(model: StoredModel): ModelSummary {
  const { id, name, category, archivedAt } = model;
  return { id, name, category, archived: archivedAt !== null };
}

function toVariant(variant: StoredVariant): VariantSummary {
  const {
    id,
    sizeValue,
    sizeType,
    sortOrder,
    colors,
    totalQty,
    availableQty,
    archivedAt,
  } = variant;
  const variantColors = toColourRefs(colors);
  return {
    id,
    sizeValue,
    sizeType,
    label: toVariantLabel({
      sizeType,
      sizeValue,
      colours: variantColors,
    }),
    sortOrder,
    colors: variantColors,
    totalQty,
    availableQty,
    outQty: totalQty - availableQty,
    archived: archivedAt !== null,
  };
}

// French order, which the database may not give with accented names.
const byName = (a: ModelSummary, b: ModelSummary) =>
  a.name.localeCompare(b.name, "fr") || a.id.localeCompare(b.id);

// --- Reading -----------------------------------------------------------------

export async function listModels(client: Client) {
  const models = await client.costumeModel.findMany({ select: modelFields });
  return models.map(toModel).sort(byName);
}

export async function findModel(
  client: Client,
  costumeModelId: string,
): Promise<ModelDetails | null> {
  const model = await client.costumeModel.findUnique({
    where: { id: costumeModelId },
    select: {
      ...modelFields,
      variants: { select: variantFields },
    },
  });
  if (!model) {
    return null;
  }
  const variants = model.variants
    .map(toVariant)
    .sort((a, b) => a.sortOrder - b.sortOrder || compareVariantOrder(a, b));
  return { ...toModel(model), variants };
}

// --- Models ------------------------------------------------------------------

export async function addModel(
  client: Client,
  { name, category }: { name: string; category: Category },
) {
  const model = await client.costumeModel.create({
    data: { name: normalizeCostumeText(name), category },
    select: { id: true },
  });
  return { status: "created" as const, costumeModelId: model.id };
}

export async function editModel(
  client: Client,
  {
    costumeModelId,
    name,
    category,
  }: { costumeModelId: string; name: string; category: Category },
) {
  const { count } = await client.costumeModel.updateMany({
    where: { id: costumeModelId },
    data: { name: normalizeCostumeText(name), category },
  });
  return {
    status: count === 1 ? ("updated" as const) : ("not-found" as const),
  };
}

// Archiving a model leaves its variants as they are (docs/DECISIONS.md, 028).
export async function setModelArchived(
  client: Client,
  { costumeModelId, archived }: { costumeModelId: string; archived: boolean },
) {
  const { count } = await client.costumeModel.updateMany({
    where: {
      id: costumeModelId,
      archivedAt: archived ? null : { not: null },
    },
    data: { archivedAt: archived ? new Date() : null },
  });
  if (count === 1) {
    return { status: archived ? ("archived" as const) : ("restored" as const) };
  }
  const model = await client.costumeModel.findUnique({
    where: { id: costumeModelId },
    select: { archivedAt: true },
  });
  if (!model) {
    return { status: "not-found" as const };
  }
  return {
    status: archived
      ? ("already-archived" as const)
      : ("already-active" as const),
  };
}

// --- Variants ----------------------------------------------------------------

type SizeHolder = {
  id: string;
  sizeValue: string | null;
  sizeType: SizeType;
  archivedAt: Date | null;
  colors: ColourRef[];
};

// The unique index is on the exact stored value: no case folding is needed.
async function variantWithSizeValue(
  client: Client,
  costumeModelId: string,
  sizeValue: string | null,
  exceptId?: string,
): Promise<SizeHolder | null> {
  if (sizeValue === null) {
    return null;
  }
  const row = await client.variant.findFirst({
    where: {
      costumeModelId,
      sizeValue,
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: {
      id: true,
      ...variantLabelSelect,
      archivedAt: true,
    },
  });
  if (!row) {
    return null;
  }
  return { ...row, colors: toColourRefs(row.colors) };
}

function sizeTaken(holder: SizeHolder) {
  return {
    status: "size-taken" as const,
    archived: holder.archivedAt !== null,
    variantId: holder.id,
    label: toVariantLabel({ ...holder, colours: holder.colors }),
  };
}

type ColourHolder = {
  id: string;
  archivedAt: Date | null;
  colors: ColourRef[];
};

// Two COLOUR variants of one model cannot have the same colours: the database
// compares no rows, so the code does (decision 036). Archived ones are read
// too, so the admin is offered to restore the hidden twin.
async function colourVariantWithSameColors(
  client: Client,
  costumeModelId: string,
  colourIds: string[],
  exceptId?: string,
): Promise<ColourHolder | null> {
  if (colourIds.length === 0) {
    return null;
  }
  const rows = await client.variant.findMany({
    where: {
      costumeModelId,
      sizeType: "COLOR",
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: {
      id: true,
      ...variantLabelSelect,
      archivedAt: true,
    },
  });
  const wanted = colourIds.map((id) => ({ id }));
  for (const row of rows) {
    const rowColors = sortColours(toColourRefs(row.colors));
    if (sameColours(wanted, rowColors)) {
      return { id: row.id, archivedAt: row.archivedAt, colors: rowColors };
    }
  }
  return null;
}

// The ids a variant may carry: every active colour, plus the deactivated ones
// it already has, so an admin can keep or remove them but not add a new one.
// The rows are locked FOR SHARE: a deactivation waits for the write, and one
// that committed while the write waited is seen here, so a colour deactivated
// in the meantime cannot be added (docs/DECISIONS.md, 036).
async function unavailableColourIds(
  client: Client,
  colourIds: string[],
  variantId?: string,
) {
  if (colourIds.length === 0) {
    return [];
  }
  const ids = Prisma.join(colourIds);
  const allowed = await (variantId === undefined
    ? client.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Colour"
        WHERE "id" IN (${ids}) AND "deactivatedAt" IS NULL
        FOR SHARE`
    : client.$queryRaw<{ id: string }[]>`
        SELECT "c"."id" AS "id" FROM "Colour" "c"
        WHERE "c"."id" IN (${ids})
          AND (
            "c"."deactivatedAt" IS NULL
            OR EXISTS (
              SELECT 1 FROM "VariantColor" "vc"
              WHERE "vc"."variantId" = ${variantId}
                AND "vc"."colourId" = "c"."id"
            )
          )
        FOR SHARE OF "c"`);
  const allowedIds = new Set(allowed.map(({ id }) => id));
  return colourIds.filter((id) => !allowedIds.has(id));
}

function colorsTaken(holder: ColourHolder) {
  const label = toVariantLabel({
    sizeType: "COLOR",
    sizeValue: null,
    colours: holder.colors,
  });
  return {
    status: "colors-taken" as const,
    archived: holder.archivedAt !== null,
    variantId: holder.id,
    label,
  };
}

function hasCode(error: unknown, code: string) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

// The model row is locked for the whole write, so two variants of one model
// cannot both take a size or a set of colours: the second waits, then sees the
// first. Archiving a model waits too, and an archive that came first is seen.
async function lockModel(
  client: Client,
  costumeModelId: string,
): Promise<{ archivedAt: Date | null } | null> {
  const [model] = await client.$queryRaw<{ archivedAt: Date | null }[]>`
    SELECT "archivedAt" FROM "CostumeModel"
    WHERE "id" = ${costumeModelId}
    FOR UPDATE`;
  return model ?? null;
}

export async function addVariant(
  client: PrismaClient,
  {
    costumeModelId,
    sizeValue,
    sizeType,
    sortOrder,
    totalQty,
    colors,
  }: {
    costumeModelId: string;
    sizeValue: string | null;
    sizeType: SizeType;
    sortOrder: number;
    totalQty: number;
    colors: string[];
  },
) {
  try {
    return await client.$transaction(async (tx) => {
      const model = await lockModel(tx, costumeModelId);
      if (!model) {
        return { status: "model-not-found" as const };
      }
      if (model.archivedAt !== null) {
        return { status: "model-archived" as const };
      }
      if ((await unavailableColourIds(tx, colors)).length > 0) {
        return { status: "color-unavailable" as const };
      }
      const holder = await variantWithSizeValue(tx, costumeModelId, sizeValue);
      if (holder) {
        return sizeTaken(holder);
      }
      if (sizeType === "COLOR") {
        const colourHolder = await colourVariantWithSameColors(
          tx,
          costumeModelId,
          colors,
        );
        if (colourHolder) {
          return colorsTaken(colourHolder);
        }
      }
      const variant = await tx.variant.create({
        data: {
          costumeModelId,
          sizeValue,
          sizeType,
          sortOrder,
          totalQty,
          availableQty: totalQty,
          colors: { create: colors.map((colourId) => ({ colourId })) },
        },
        select: { id: true },
      });
      return { status: "created" as const, variantId: variant.id };
    });
  } catch (error) {
    // Two admins added the same size at once: the index decided. A COLOUR
    // variant has no size index, so a unique violation there is not ours to
    // explain: it is rethrown instead of blaming a size that does not exist.
    if (hasCode(error, "P2002") && sizeValue !== null) {
      const raced = await variantWithSizeValue(
        client,
        costumeModelId,
        sizeValue,
      );
      return raced
        ? sizeTaken(raced)
        : {
            status: "size-taken" as const,
            archived: false,
            variantId: null,
            label: sizeValue,
          };
    }
    if (hasCode(error, "P2003")) {
      return { status: "model-not-found" as const };
    }
    throw error;
  }
}

// One transaction: the size and order change with the stock, or neither does.
export async function updateVariant(
  client: PrismaClient,
  {
    variantId,
    sizeValue,
    sizeType,
    sortOrder,
    totalQty,
    previousTotal,
    colors,
  }: {
    variantId: string;
    sizeValue: string | null;
    sizeType: SizeType;
    sortOrder: number;
    totalQty: number;
    previousTotal: number;
    colors: string[];
  },
) {
  // The difference the admin asked for, not the total: a reservation or a
  // return that landed since the form was opened keeps its effect.
  const difference = totalQty - previousTotal;
  const variant = await client.variant.findUnique({
    where: { id: variantId },
    select: { costumeModelId: true },
  });
  if (!variant) {
    return { status: "not-found" as const };
  }
  const { costumeModelId } = variant;

  try {
    return await client.$transaction(async (tx) => {
      const model = await lockModel(tx, costumeModelId);
      if (!model) {
        return { status: "not-found" as const };
      }
      // The variant's own deactivated colours stay allowed, so the form can
      // keep them checked or untick them, but a new one cannot be added.
      if ((await unavailableColourIds(tx, colors, variantId)).length > 0) {
        return { status: "color-unavailable" as const };
      }
      const holder = await variantWithSizeValue(
        tx,
        costumeModelId,
        sizeValue,
        variantId,
      );
      if (holder) {
        return sizeTaken(holder);
      }
      if (sizeType === "COLOR") {
        const colourHolder = await colourVariantWithSameColors(
          tx,
          costumeModelId,
          colors,
          variantId,
        );
        if (colourHolder) {
          return colorsTaken(colourHolder);
        }
      }

      // Stock rules 2 and 9: one relative update, with its condition in the
      // WHERE clause. Nothing is read and written back.
      const changed = await tx.$executeRaw`
        UPDATE "Variant"
        SET "totalQty" = "totalQty" + ${difference},
            "availableQty" = "availableQty" + ${difference},
            "updatedAt" = now()
        WHERE "id" = ${variantId}
          AND "availableQty" + ${difference} >= 0`;
      if (changed === 0) {
        const current = await tx.variant.findUnique({
          where: { id: variantId },
          select: { totalQty: true, availableQty: true },
        });
        if (!current) {
          return { status: "not-found" as const };
        }
        return {
          status: "not-enough-available" as const,
          outQty: current.totalQty - current.availableQty,
        };
      }

      await tx.variant.update({
        where: { id: variantId },
        data: {
          sizeValue,
          sizeType,
          sortOrder,
          colors: {
            deleteMany: {},
            create: colors.map((colourId) => ({ colourId })),
          },
        },
      });
      return { status: "updated" as const };
    });
  } catch (error) {
    // The unique index refused the new size after another admin took it. The
    // transaction is rolled back: the stock change went with it. A COLOUR
    // variant has no size index, so its unique violation is rethrown.
    if (hasCode(error, "P2002") && sizeValue !== null) {
      const holder = await variantWithSizeValue(
        client,
        costumeModelId,
        sizeValue,
        variantId,
      );
      return holder
        ? sizeTaken(holder)
        : {
            status: "size-taken" as const,
            archived: false,
            variantId: null,
            label: sizeValue,
          };
    }
    throw error;
  }
}

export async function setVariantArchived(
  client: Client,
  { variantId, archived }: { variantId: string; archived: boolean },
) {
  const { count } = await client.variant.updateMany({
    where: {
      id: variantId,
      archivedAt: archived ? null : { not: null },
    },
    data: { archivedAt: archived ? new Date() : null },
  });
  if (count === 1) {
    return { status: archived ? ("archived" as const) : ("restored" as const) };
  }
  const variant = await client.variant.findUnique({
    where: { id: variantId },
    select: { archivedAt: true },
  });
  if (!variant) {
    return { status: "not-found" as const };
  }
  return {
    status: archived
      ? ("already-archived" as const)
      : ("already-active" as const),
  };
}
