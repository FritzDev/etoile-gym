// The rules for managing the costume catalogue (docs/DECISIONS.md, 012 and
// 028; "Stock rules" in docs/TECHNICAL_PLAN.md). Server only. The Server
// Actions check the session, the role and validate the input before calling
// these functions.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { Category, Color, SizeType } from "@/generated/prisma/enums";
import { sortColors } from "@/lib/catalogue/colors";
import { normalizeCostumeText } from "@/lib/catalogue/costume-text";

type Client = PrismaClient | Prisma.TransactionClient;

export type ModelSummary = {
  id: string;
  name: string;
  category: Category;
  archived: boolean;
};

export type VariantSummary = {
  id: string;
  label: string;
  sizeType: SizeType;
  sortOrder: number;
  colors: Color[];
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
  label: true,
  sizeType: true,
  sortOrder: true,
  colors: { select: { color: true } },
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
    label,
    sizeType,
    sortOrder,
    colors,
    totalQty,
    availableQty,
    archivedAt,
  } = variant;
  return {
    id,
    label,
    sizeType,
    sortOrder,
    colors: sortColors(colors.map(({ color }) => color)),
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
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.label.localeCompare(b.label, "fr"),
    );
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

type LabelHolder = { id: string; label: string; archivedAt: Date | null };

// The unique index uses lower(label): the comparison must too.
async function variantWithLabel(
  client: Client,
  costumeModelId: string,
  label: string,
  exceptId?: string,
) {
  const except = exceptId ? Prisma.sql`AND "id" <> ${exceptId}` : Prisma.empty;
  const rows = await client.$queryRaw<LabelHolder[]>`
    SELECT "id", "label", "archivedAt" FROM "Variant"
    WHERE "costumeModelId" = ${costumeModelId}
      AND lower("label") = lower(${label})
      ${except}
    LIMIT 1`;
  return rows[0] ?? null;
}

function labelTaken(holder: LabelHolder) {
  return {
    status: "label-taken" as const,
    archived: holder.archivedAt !== null,
    variantId: holder.id,
    label: holder.label,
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

export async function addVariant(
  client: PrismaClient,
  {
    costumeModelId,
    label,
    sizeType,
    sortOrder,
    totalQty,
    colors,
  }: {
    costumeModelId: string;
    label: string;
    sizeType: SizeType;
    sortOrder: number;
    totalQty: number;
    colors: Color[];
  },
) {
  const normalized = normalizeCostumeText(label);
  try {
    return await client.$transaction(async (tx) => {
      // Share the model row with archiving: once this transaction holds it, an
      // archive waits, and an archive that came first is seen here.
      const [model] = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
        SELECT "archivedAt" FROM "CostumeModel"
        WHERE "id" = ${costumeModelId}
        FOR SHARE`;
      if (!model) {
        return { status: "model-not-found" as const };
      }
      if (model.archivedAt !== null) {
        return { status: "model-archived" as const };
      }
      const holder = await variantWithLabel(tx, costumeModelId, normalized);
      if (holder) {
        return labelTaken(holder);
      }
      const variant = await tx.variant.create({
        data: {
          costumeModelId,
          label: normalized,
          sizeType,
          sortOrder,
          totalQty,
          availableQty: totalQty,
          colors: { create: colors.map((color) => ({ color })) },
        },
        select: { id: true },
      });
      return { status: "created" as const, variantId: variant.id };
    });
  } catch (error) {
    // Two admins added the same label at once: the index decided.
    if (hasCode(error, "P2002")) {
      const raced = await variantWithLabel(client, costumeModelId, normalized);
      return raced
        ? labelTaken(raced)
        : {
            status: "label-taken" as const,
            archived: false,
            variantId: null,
            label: normalized,
          };
    }
    if (hasCode(error, "P2003")) {
      return { status: "model-not-found" as const };
    }
    throw error;
  }
}

// One transaction: the label and order change with the stock, or neither does.
export async function updateVariant(
  client: PrismaClient,
  {
    variantId,
    label,
    sizeType,
    sortOrder,
    totalQty,
    previousTotal,
    colors,
  }: {
    variantId: string;
    label: string;
    sizeType: SizeType;
    sortOrder: number;
    totalQty: number;
    previousTotal: number;
    colors: Color[];
  },
) {
  const normalized = normalizeCostumeText(label);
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
      const holder = await variantWithLabel(
        tx,
        costumeModelId,
        normalized,
        variantId,
      );
      if (holder) {
        return labelTaken(holder);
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
          label: normalized,
          sizeType,
          sortOrder,
          colors: {
            deleteMany: {},
            create: colors.map((color) => ({ color })),
          },
        },
      });
      return { status: "updated" as const };
    });
  } catch (error) {
    // The unique index refused the new label after another admin took it. The
    // transaction is rolled back: the stock change went with it.
    if (hasCode(error, "P2002")) {
      const holder = await variantWithLabel(
        client,
        costumeModelId,
        normalized,
        variantId,
      );
      return holder
        ? labelTaken(holder)
        : {
            status: "label-taken" as const,
            archived: false,
            variantId: null,
            label: normalized,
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
