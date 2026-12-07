// Recording what came back from a handout, and what did not ("Stock rules" in
// docs/TECHNICAL_PLAN.md, rules 4, 6 and 8; docs/DECISIONS.md, 010 and 028).
// One return closes the reservation: what came back goes available again, and
// the rest, missing or damaged, leaves the stock for good. A late or repaired
// item is added back by adjusting stock, never by a second return. Server
// only. The Server Action checks the session, the role and validates the
// input before calling this, and wraps the change in one transaction.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  compareVariantOrder,
  toVariantLabelFromRow,
  variantLabelSelect,
} from "@/lib/catalogue/sizes";
import {
  defaultPageSize,
  type PageBatch,
  type PageCursor,
  parseListSearch,
  readLimit,
  takePageBatch,
} from "@/lib/core/pagination";

type Client = PrismaClient | Prisma.TransactionClient;

// What the return form answers for one line.
export type ReturnLineChange = {
  lineId: string;
  returnedQty: number;
};

// Why a return was refused, when the reservation row was not held.
export type RecordReturnRefusal =
  // No reservation has that id.
  | { status: "not-found" }
  // The reservation is not CHECKED_OUT: reserved, cancelled, or already
  // returned. Another admin recorded the return meanwhile: nothing changed
  // here.
  | { status: "not-checked-out" };

export type RecordReturnResult =
  | RecordReturnRefusal
  // The form's lines do not match the reservation's open lines: a stale page
  // or a crafted call. Nothing changed.
  | { status: "invalid-lines" }
  | { status: "returned" };

export async function recordReturn(
  client: Client,
  {
    reservationId,
    adminId,
    lines,
  }: {
    reservationId: string;
    adminId: string;
    lines: ReturnLineChange[];
  },
): Promise<RecordReturnResult> {
  // Stock rule 6: the reservation row is held first, with the expected status
  // in the condition. The row's own fields do not change yet, so a refusal
  // below changes nothing, not even "updatedAt". A second return waits here
  // and then matches no row once the first one has committed.
  const held = await client.$queryRaw<{ held: number }[]>`
    SELECT 1 AS held
    FROM "Reservation"
    WHERE "id" = ${reservationId} AND "status" = 'CHECKED_OUT'
    FOR UPDATE`;
  if (held.length === 0) {
    return refusalOf(client, reservationId);
  }

  // The lines that were handed out. A removed line gave its quantity back
  // before the handout, so it is not part of the return. Lines cannot change
  // from here: removing one requires the RESERVED status, and this
  // transaction holds the row.
  const openLines = await client.reservationLine.findMany({
    where: { reservationId, removedAt: null },
    select: { id: true, variantId: true, quantity: true },
  });

  // The form must answer for every open line exactly once, within what was
  // booked: the return sets a returned quantity on each of them
  // (docs/DECISIONS.md, 028). An answer for another line, a repeated answer,
  // or a quantity beyond what was booked is a stale form or a crafted call.
  const answers = new Map<string, number>();
  for (const { lineId, returnedQty } of lines) {
    answers.set(lineId, returnedQty);
  }
  const joined = openLines.flatMap(({ id, ...line }) => {
    const returnedQty = answers.get(id);
    return returnedQty === undefined
      ? []
      : [{ ...line, lineId: id, returnedQty }];
  });
  if (
    answers.size !== lines.length ||
    answers.size !== openLines.length ||
    joined.length !== openLines.length ||
    joined.some(
      ({ returnedQty, quantity }) => returnedQty < 0 || returnedQty > quantity,
    )
  ) {
    return { status: "invalid-lines" };
  }

  // Stock rule 6: the status change names the status it expects. The row is
  // held by this transaction, so the condition stays as a guard, not as the
  // lock. The database's clock stamps the date and the signed-in admin is
  // recorded, as everywhere here.
  await client.$executeRaw`
    UPDATE "Reservation"
    SET "status" = 'RETURNED', "returnedAt" = now(),
        "returnedById" = ${adminId}, "updatedAt" = now()
    WHERE "id" = ${reservationId} AND "status" = 'CHECKED_OUT'`;

  // Stock rules 4 and 8: each variant in id order, so simultaneous operations
  // cannot deadlock on the variant rows. What came back goes available again
  // and the rest leaves the stock. Relative updates, never a read written
  // back (stock rule 2).
  const ordered = [...joined].sort((a, b) =>
    a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0,
  );
  for (const { lineId, variantId, quantity, returnedQty } of ordered) {
    await client.reservationLine.update({
      where: { id: lineId },
      data: { returnedQty },
    });
    await client.variant.update({
      where: { id: variantId },
      data: {
        availableQty: { increment: returnedQty },
        totalQty: { decrement: quantity - returnedQty },
      },
    });
  }
  return { status: "returned" };
}

// Why the row was not held: no such reservation, or another admin's change.
// The row is not locked here: this only names a refusal for a change that has
// already been refused.
async function refusalOf(
  client: Client,
  reservationId: string,
): Promise<RecordReturnRefusal> {
  const reservation = await client.reservation.findUnique({
    where: { id: reservationId },
    select: { status: true },
  });
  return reservation ? { status: "not-checked-out" } : { status: "not-found" };
}

// One line of the list of all losses: what a return recorded as missing or
// damaged, with the return's date and admin.
export type LossLine = {
  lineId: string;
  reservationId: string;
  // The team the reservation was made for, by id and by the name it was copied
  // with, so two teams that took the same name stay apart.
  teamId: string;
  teamName: string;
  coachName: string;
  // When the return was recorded, and by which admin. The database check for
  // RETURNED guarantees both exist; nullable so a missing one is visible on
  // the screen instead of hidden behind a cast or a made-up value.
  returnedAt: Date | null;
  returnedByName: string | null;
  // The model's id, and the name the screen shows: a name is not unique, so
  // only the id tells two models apart.
  costumeModelId: string;
  costumeModelName: string;
  label: string;
  // What was booked, what came back, what did not.
  quantity: number;
  returnedQty: number;
  missingQty: number;
  // The variant's order in its model, as the query read it.
  sortOrder: number;
};

const lossSelect = {
  id: true,
  reservationId: true,
  quantity: true,
  returnedQty: true,
  variant: {
    select: {
      ...variantLabelSelect,
      sortOrder: true,
      costumeModel: { select: { id: true, name: true } },
    },
  },
  reservation: {
    select: {
      teamId: true,
      teamName: true,
      returnedAt: true,
      coach: { select: { name: true } },
      returnedBy: { select: { name: true } },
    },
  },
} satisfies Prisma.ReservationLineSelect;

// The row the losses query reads, as the unit test builds it too.
export type StoredLossLine = Prisma.ReservationLineGetPayload<{
  select: typeof lossSelect;
}>;

export type LossFilters = {
  search: string;
};

export type LossFiltersInput = {
  [key: string]: string | string[] | undefined;
};

export function parseLossFilters(input: LossFiltersInput): LossFilters {
  return { search: parseListSearch(input.q) };
}

export function hasActiveLossFilters(filters: LossFilters) {
  return filters.search !== "";
}

type LossIdRow = {
  id: string;
  returnedAt: Date;
  modelKey: string;
  sortOrder: number;
};

// The ids of one page: most recent return first, then the model and variant
// order the screen shows within that return, then the line's id. The cursor
// therefore follows the screen, so a return longer than a page keeps its lines
// in order across the boundary (docs/DECISIONS.md, 044 and 048).
async function readLossIdRows(
  client: Client,
  filters: LossFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`l."removedAt" IS NULL`,
    Prisma.sql`l."returnedQty" IS NOT NULL AND l."returnedQty" < l."quantity"`,
    Prisma.sql`r."status" = 'RETURNED'`,
  ];
  if (filters.search !== "") {
    conditions.push(Prisma.sql`(
      strpos(
        public."catalogue_name_key"(m."name"),
        public."catalogue_name_key"(${filters.search})
      ) > 0
      OR strpos(
        public."catalogue_name_key"(r."teamName"),
        public."catalogue_name_key"(${filters.search})
      ) > 0
      OR strpos(
        public."catalogue_name_key"(u."name"),
        public."catalogue_name_key"(${filters.search})
      ) > 0
    )`);
  }
  if (cursor !== null) {
    const at = cursor.key[0];
    const returnedAt = at instanceof Date ? at : new Date(String(at));
    const modelKey = String(cursor.key[1] ?? "");
    const sortOrder = Number(cursor.key[2] ?? 0);
    conditions.push(Prisma.sql`(
      r."returnedAt" < ${returnedAt}
      OR (
        r."returnedAt" = ${returnedAt}
        AND (
          public."catalogue_name_key"(m."name") > ${modelKey}
          OR (
            public."catalogue_name_key"(m."name") = ${modelKey}
            AND (
              v."sortOrder" > ${sortOrder}
              OR (
                v."sortOrder" = ${sortOrder}
                AND l."id" > ${cursor.id}
              )
            )
          )
        )
      )
    )`);
  }
  return client.$queryRaw<LossIdRow[]>(Prisma.sql`
    SELECT l."id", r."returnedAt",
      public."catalogue_name_key"(m."name") AS "modelKey",
      v."sortOrder"
    FROM "ReservationLine" l
    JOIN "Reservation" r ON r."id" = l."reservationId"
    JOIN "Variant" v ON v."id" = l."variantId"
    JOIN "CostumeModel" m ON m."id" = v."costumeModelId"
    JOIN "User" u ON u."id" = r."coachId"
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY r."returnedAt" DESC,
      public."catalogue_name_key"(m."name"),
      v."sortOrder",
      l."id"
    LIMIT ${take}
  `);
}

export type LossPageItem = LossLine & { id: string };

// The losses list, one page at a time, with the pages the address claims.
export async function readLossesPages(
  client: Client,
  filters: LossFilters,
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageBatch<LossPageItem>> {
  const take = pageSize * pageCount;
  const ids = await readLossIdRows(client, filters, cursor, readLimit(take));
  const rows = await client.reservationLine.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: lossSelect,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [
    row.returnedAt,
    row.modelKey,
    row.sortOrder,
  ]);
  const selected = page.items.flatMap(({ id }) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
  // LossLine has no `id`: the page's cursor named the line's id already.
  const losses = lossesOf(selected).map((loss) => ({
    ...loss,
    id: loss.lineId,
  }));
  return {
    items: losses,
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

// The list of all losses: every line of a recorded return whose quantity did
// not all come back. A removed line was never handed out, so it is not a
// loss; a fully returned line lost nothing, and the database keeps it out
// of what is read. The database check for RETURNED guarantees the date and
// the admin exist (docs/DECISIONS.md, 028).
export async function listLosses(client: Client): Promise<LossLine[]> {
  const rows = await client.reservationLine.findMany({
    where: {
      removedAt: null,
      // Only a return sets a returned quantity, and only a line that lost
      // something is a loss: the filter runs in the database, against the
      // quantity of the same row.
      returnedQty: {
        not: null,
        lt: client.reservationLine.fields.quantity,
      },
      reservation: { status: "RETURNED" },
    },
    select: lossSelect,
    // Most recent return first, then ordered the way the screens next to it
    // order lines (docs/lessons-learned.md, L25): by model, then by the
    // variant's sort order. The database cannot rank a derived label, so
    // `lossesOf` finishes the order with the value's rank and then the label;
    // the stored value's text order is never used.
    orderBy: [
      { reservation: { returnedAt: "desc" } },
      { variant: { costumeModel: { name: "asc" } } },
      { variant: { sortOrder: "asc" } },
    ],
  });
  return lossesOf(rows);
}

// What the rows above become on the screen: only the lines that lost
// something, most recent return first, then ordered the way the screens next
// to it order lines. A row the query should not have returned — one without a
// returned quantity, or fully returned — counts as nothing came back: the
// query filters, this only keeps the screen honest.
export function lossesOf(rows: StoredLossLine[]): LossLine[] {
  return rows
    .filter(({ quantity, returnedQty }) => (returnedQty ?? 0) < quantity)
    .map((row) => ({
      row,
      line: {
        lineId: row.id,
        reservationId: row.reservationId,
        teamId: row.reservation.teamId,
        teamName: row.reservation.teamName,
        coachName: row.reservation.coach.name,
        // Kept as read, missing value included: the screen guards them, the
        // way the handout page guards its dates and names.
        returnedAt: row.reservation.returnedAt,
        returnedByName: row.reservation.returnedBy?.name ?? null,
        costumeModelId: row.variant.costumeModel.id,
        costumeModelName: row.variant.costumeModel.name,
        label: toVariantLabelFromRow(row.variant),
        sortOrder: row.variant.sortOrder,
        quantity: row.quantity,
        returnedQty: row.returnedQty ?? 0,
        missingQty: row.quantity - (row.returnedQty ?? 0),
      },
    }))
    .sort((a, b) => {
      // A row without a date, were it ever to appear, sorts as the oldest.
      const aTime = a.line.returnedAt?.getTime() ?? 0;
      const bTime = b.line.returnedAt?.getTime() ?? 0;
      if (aTime !== bTime) {
        return bTime - aTime;
      }
      const byModel = a.line.costumeModelName.localeCompare(
        b.line.costumeModelName,
        "fr",
      );
      if (byModel !== 0) {
        return byModel;
      }
      if (a.line.sortOrder !== b.line.sortOrder) {
        return a.line.sortOrder - b.line.sortOrder;
      }
      return compareVariantOrder(
        { ...a.row.variant, label: a.line.label },
        { ...b.row.variant, label: b.line.label },
      );
    })
    .map(({ line }) => line);
}
