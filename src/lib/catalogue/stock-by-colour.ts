// Counting an article's stock per colour, or no longer (docs/DECISIONS.md, 080;
// "Stock rules" in docs/TECHNICAL_PLAN.md). Server only. The Server Action
// checks the session, the role and validates the input before calling these
// functions.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { SizeType } from "@/generated/prisma/enums";
import type { StockByColourResult } from "@/lib/catalogue/action-results";
import {
  lockModel,
  modelColourIds,
  unavailableColourIds,
} from "@/lib/catalogue/catalogue";
import { sizeValueLabel, sizeValueRank } from "@/lib/catalogue/sizes";

export type StockLine = {
  sizeType: SizeType;
  sizeValue: string;
  // A colour when the article starts counting by colour, null when it stops.
  colourId: string | null;
  totalQty: number;
};

// One size of an article, whatever its colours: what the conversion form asks a
// quantity for.
export type StockSize = {
  sizeType: SizeType;
  sizeValue: string;
  label: string;
  // What the active variants of the size hold, and how much of it is reserved
  // or checked out.
  totalQty: number;
  outQty: number;
};

const sizeKey = (size: { sizeType: SizeType; sizeValue: string }) =>
  `${size.sizeType}|${size.sizeValue}`;

// The sizes of an article's active variants, colours merged, in the order the
// screens list them. Reads only: the conversion decides again under its lock.
export async function readStockSizes(
  client: Pick<PrismaClient, "variant">,
  articleModelId: string,
): Promise<StockSize[]> {
  const variants = await client.variant.findMany({
    where: { articleModelId, archivedAt: null },
    select: {
      sizeType: true,
      sizeValue: true,
      sortOrder: true,
      totalQty: true,
      availableQty: true,
    },
  });
  const sizes = new Map<string, StockSize & { sortOrder: number }>();
  for (const variant of variants) {
    const key = sizeKey(variant);
    const known = sizes.get(key);
    const out = variant.totalQty - variant.availableQty;
    if (known) {
      known.totalQty += variant.totalQty;
      known.outQty += out;
      known.sortOrder = Math.min(known.sortOrder, variant.sortOrder);
    } else {
      sizes.set(key, {
        sizeType: variant.sizeType,
        sizeValue: variant.sizeValue,
        label: sizeValueLabel(variant.sizeType, variant.sizeValue),
        totalQty: variant.totalQty,
        outQty: out,
        sortOrder: variant.sortOrder,
      });
    }
  }
  return [...sizes.values()]
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        sizeValueRank(a.sizeType, a.sizeValue) -
          sizeValueRank(b.sizeType, b.sizeValue) ||
        a.label.localeCompare(b.label, "fr"),
    )
    .map(({ sortOrder: _sortOrder, ...size }) => size);
}

// Thrown inside the transaction to roll back what was already written, and
// caught outside it: a result returned from the callback would commit.
class ConversionRefused extends Error {
  constructor(readonly result: StockByColourResult) {
    super("Stock conversion refused");
  }
}

// One transaction that locks the article row, as the booking, the cancellation
// and the quantity edit do, so a confirmation in flight waits or is waited for:
// the one that comes second sees the other's result. Nothing of the article may
// be reserved or checked out. The active variants are archived, never deleted,
// so past reservations still read them; the new ones are created with the
// admin's quantities. Nothing reads a quantity and writes it back.
export async function setStockByColour(
  client: PrismaClient,
  {
    articleModelId,
    enabled,
    lines,
  }: { articleModelId: string; enabled: boolean; lines: readonly StockLine[] },
): Promise<StockByColourResult> {
  try {
    return await client.$transaction(async (tx) => {
      const model = await lockModel(tx, articleModelId);
      if (!model) {
        return { status: "not-found" as const };
      }
      if (model.archivedAt !== null) {
        return { status: "model-archived" as const };
      }
      if (model.stockByColour === enabled) {
        return { status: "already-set" as const };
      }

      const active = await tx.variant.findMany({
        where: { articleModelId, archivedAt: null },
        select: {
          id: true,
          sizeType: true,
          sizeValue: true,
          sortOrder: true,
          totalQty: true,
          availableQty: true,
        },
        orderBy: { id: "asc" },
      });
      const outQty = active.reduce(
        (sum, { totalQty, availableQty }) => sum + totalQty - availableQty,
        0,
      );
      if (outQty > 0) {
        return { status: "stock-out" as const, outQty };
      }

      // The form was drawn from the sizes of the moment: every size still there
      // has a quantity, and no other size is invented.
      const sizeOrders = new Map<string, number>();
      for (const variant of active) {
        const key = sizeKey(variant);
        sizeOrders.set(
          key,
          Math.min(sizeOrders.get(key) ?? variant.sortOrder, variant.sortOrder),
        );
      }
      const counted = new Set(lines.map(sizeKey));
      if (
        counted.size !== sizeOrders.size ||
        [...counted].some((key) => !sizeOrders.has(key))
      ) {
        return { status: "sizes-changed" as const };
      }

      if (enabled) {
        const articleColourIds = await modelColourIds(tx, articleModelId);
        if (articleColourIds.length === 0) {
          return { status: "no-colour" as const };
        }
        const colourIds = [
          ...new Set(lines.flatMap(({ colourId }) => colourId ?? [])),
        ];
        if (colourIds.some((id) => !articleColourIds.includes(id))) {
          return { status: "colour-not-of-article" as const };
        }
        // A deactivated colour is never newly chosen (docs/DECISIONS.md, 036).
        if ((await unavailableColourIds(tx, colourIds)).length > 0) {
          return { status: "color-unavailable" as const };
        }
      }

      // The old variants go first, with their condition in the WHERE clause:
      // nothing is archived unless every one of them is still untouched.
      if (active.length > 0) {
        const archived = await tx.$executeRaw`
          UPDATE "ArticleVariant"
          SET "archivedAt" = now(), "updatedAt" = now()
          WHERE "id" IN (${Prisma.join(active.map(({ id }) => id))})
            AND "archivedAt" IS NULL
            AND "availableQty" = "totalQty"`;
        // The article row is locked, so no booking can have changed a quantity
        // since the read above: a variant archived meanwhile is the only way
        // for the count to differ (archiving one variant does not take the
        // lock).
        if (archived !== active.length) {
          throw new ConversionRefused({ status: "sizes-changed" });
        }
      }

      const toCreate: Prisma.VariantCreateManyInput[] = [];
      for (const line of lines) {
        // An earlier period of the same mode may have left the variant of this
        // size and colour archived (the unique index keeps it): it comes back
        // with the new quantity. Its own pieces still out stay out.
        const previous = await tx.variant.findFirst({
          where: {
            articleModelId,
            sizeValue: line.sizeValue,
            colourId: line.colourId,
          },
          select: { id: true, totalQty: true, availableQty: true },
        });
        if (!previous) {
          toCreate.push({
            articleModelId,
            colourId: line.colourId,
            sizeValue: line.sizeValue,
            sizeType: line.sizeType,
            sortOrder: sizeOrders.get(sizeKey(line)) ?? 0,
            totalQty: line.totalQty,
            availableQty: line.totalQty,
          });
          continue;
        }
        const changed = await tx.$executeRaw`
          UPDATE "ArticleVariant"
          SET "availableQty" = "availableQty" + ${line.totalQty} - "totalQty",
              "totalQty" = ${line.totalQty},
              "archivedAt" = NULL,
              "sortOrder" = ${sizeOrders.get(sizeKey(line)) ?? 0},
              "updatedAt" = now()
          WHERE "id" = ${previous.id}
            AND "availableQty" + ${line.totalQty} - "totalQty" >= 0`;
        if (changed === 0) {
          throw new ConversionRefused({
            status: "not-enough-available",
            outQty: previous.totalQty - previous.availableQty,
          });
        }
      }
      if (toCreate.length > 0) {
        await tx.variant.createMany({ data: toCreate });
      }

      await tx.articleModel.update({
        where: { id: articleModelId },
        data: { stockByColour: enabled },
        // Without the legacy category column (docs/DECISIONS.md, 083).
        select: { id: true },
      });
      return { status: "converted" as const, stockByColour: enabled };
    });
  } catch (error) {
    if (error instanceof ConversionRefused) {
      return error.result;
    }
    throw error;
  }
}
