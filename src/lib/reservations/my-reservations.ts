// The coach's own reservations: what the list shows, and what frees stock
// again before checkout ("Stock rules" in docs/TECHNICAL_PLAN.md;
// docs/DECISIONS.md, 010, 028 and 062). Server only. The Server Actions
// check the session, the role and validate the input before calling these
// functions, and wrap each call in one transaction (stock rule 6).
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { ReservationStatus } from "@/generated/prisma/enums";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import {
  compareVariantOrder,
  toVariantLabelFromRow,
  variantLabelSelect,
} from "@/lib/catalogue/sizes";
import {
  defaultPageSize,
  firstListValue,
  type PageBatch,
  type PageCursor,
  readLimit,
  takePageBatch,
} from "@/lib/core/pagination";
import {
  restoreReservationStock,
  restoreStock,
} from "@/lib/reservations/reservation-stock";

type Client = PrismaClient | Prisma.TransactionClient;

// What a refusal names, when a conditional update on a reservation matched
// no row.
type StatusRefusal =
  // No reservation of this coach has that id: another coach's reservation is
  // indistinguishable from one that never existed.
  | { status: "not-found" }
  // The reservation is not RESERVED any more: cancelled, checked out or
  // returned. Nothing changed.
  | { status: "not-reserved" };

export type MyReservationLine = {
  id: string;
  variantId: string;
  quantity: number;
  // Set when the return is recorded: from 0 to the quantity
  // (docs/GLOSSARY.md, life cycle). A removed line never has one.
  returnedQty: number | null;
  // Set when the coach removed the line before checkout. It stays in the
  // history (docs/DECISIONS.md, 010).
  removedAt: Date | null;
  articleModelName: string;
  label: string;
};

export type MyReservation = {
  id: string;
  status: ReservationStatus;
  teamName: string;
  // When the reservation was confirmed.
  createdAt: Date;
  // When the articles were handed out.
  checkedOutAt: Date | null;
  cancelledAt: Date | null;
  // When the return was recorded.
  returnedAt: Date | null;
  lines: MyReservationLine[];
};

const myReservationSelect = {
  id: true,
  status: true,
  teamName: true,
  createdAt: true,
  checkedOutAt: true,
  cancelledAt: true,
  returnedAt: true,
  lines: {
    // The same order as the catalogue (src/lib/catalogue/
    // catalogue-browse.ts): by model, then by the variant's sort order.
    // The database cannot rank a derived label, so the map below finishes
    // the order; the stored value's text order is never used.
    orderBy: [
      { variant: { articleModel: { name: "asc" } } },
      { variant: { sortOrder: "asc" } },
    ],
    select: {
      id: true,
      variantId: true,
      quantity: true,
      returnedQty: true,
      removedAt: true,
      variant: {
        select: {
          ...variantLabelSelect,
          sortOrder: true,
          articleModel: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.ReservationSelect;

type StoredMyReservation = Prisma.ReservationGetPayload<{
  select: typeof myReservationSelect;
}>;

function toMyReservation({
  lines,
  ...reservation
}: StoredMyReservation): MyReservation {
  const labelled = lines.map((line) => ({
    line,
    label: toVariantLabelFromRow(line.variant),
  }));
  labelled.sort(
    (a, b) =>
      a.line.variant.articleModel.name.localeCompare(
        b.line.variant.articleModel.name,
        "fr",
      ) ||
      a.line.variant.sortOrder - b.line.variant.sortOrder ||
      compareVariantOrder(
        { ...a.line.variant, label: a.label },
        { ...b.line.variant, label: b.label },
      ),
  );
  return {
    ...reservation,
    lines: labelled.map(({ line: { variant, ...line }, label }) => ({
      ...line,
      articleModelName: variant.articleModel.name,
      label,
    })),
  };
}

// What the coach may act on: only their own reservations, only while
// RESERVED, and only lines that are still open. Everything else is history.
export async function listMyReservations(
  client: Client,
  { coachId }: { coachId: string },
): Promise<MyReservation[]> {
  const reservations = await client.reservation.findMany({
    where: { coachId },
    orderBy: { createdAt: "desc" },
    select: myReservationSelect,
  });
  return reservations.map(toMyReservation);
}

// --- Reading a page -----------------------------------------------------------

// The two tabs of the coach's list: what is still running, and what is closed
// (docs/design/redesign/README.md, screens → Coach). A reservation moves from
// one to the other with its status, never with a second list.
export type MyReservationTab = "current" | "past";

export const myReservationTabStatuses: Record<
  MyReservationTab,
  ReservationStatus[]
> = {
  current: ["RESERVED", "CHECKED_OUT"],
  past: ["RETURNED", "CANCELLED"],
};

// A coach has few reservations, so this list has no search: it is narrowed by
// its tab and by nothing else (docs/DECISIONS.md, 060). `q` is still read by
// nobody, which lets an old address open the full list.
export type MyReservationFilters = {
  tab: MyReservationTab;
};

export type MyReservationFiltersInput = {
  [key: string]: string | string[] | undefined;
};

export function parseMyReservationFilters(
  input: MyReservationFiltersInput,
): MyReservationFilters {
  return {
    tab: firstListValue(input.tab) === "past" ? "past" : "current",
  };
}

type MyReservationIdRow = { id: string; createdAt: Date };

// The page's ids, most recent first.
async function readMyReservationIdRows(
  client: Client,
  { coachId }: { coachId: string },
  filters: MyReservationFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const statuses = myReservationTabStatuses[filters.tab];
  const conditions: Prisma.Sql[] = [
    Prisma.sql`r."coachId" = ${coachId}`,
    Prisma.sql`r."status"::text IN (${Prisma.join(
      statuses.map((status) => Prisma.sql`${status}`),
    )})`,
  ];
  if (cursor !== null) {
    const key = cursor.key[0];
    const createdAt = key instanceof Date ? key : new Date(String(key));
    // The cursor is sent as an ISO string cast to the column's type: a Date
    // parameter reaches PostgreSQL as a UTC wall clock with no offset, which a
    // session whose TimeZone is not UTC shifts (docs/lessons-learned.md, L65).
    const createdAtIso = createdAt.toISOString();
    conditions.push(Prisma.sql`(
      r."createdAt" < ${createdAtIso}::timestamptz
      OR (
        r."createdAt" = ${createdAtIso}::timestamptz
        AND r."id" < ${cursor.id}
      )
    )`);
  }
  // The date is read as a UTC timestamp: PostgreSQL renders timestamptz in
  // the session's TimeZone, and the driver adapter reads that wall clock as
  // UTC, which would shift the next cursor on a non-UTC session.
  return client.$queryRaw<MyReservationIdRow[]>(Prisma.sql`
    SELECT r."id", r."createdAt" AT TIME ZONE 'UTC' AS "createdAt"
    FROM "Reservation" r
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY r."createdAt" DESC, r."id" DESC
    LIMIT ${take}
  `);
}

export type MyReservationCounts = Record<MyReservationTab, number>;

// The statuses of a tab as a SQL list, so the counts and the cards below read
// the same map (myReservationTabStatuses) instead of repeating it.
function tabStatusesSql(tab: MyReservationTab) {
  return Prisma.join(
    myReservationTabStatuses[tab].map((status) => Prisma.sql`${status}`),
  );
}

const myReservationTabs: MyReservationTab[] = ["current", "past"];

// What each tab's label counts (docs/DECISIONS.md, 044): a true total needs
// its own count query. A status that belongs to no tab is not counted, exactly
// as the list does not show it.
export async function countMyReservations(
  client: Client,
  { coachId }: { coachId: string },
): Promise<MyReservationCounts> {
  const rows = await client.$queryRaw<
    { tab: MyReservationTab; total: number }[]
  >(Prisma.sql`
    SELECT
      CASE ${Prisma.join(
        myReservationTabs.map(
          (tab) =>
            Prisma.sql`WHEN r."status"::text IN (${tabStatusesSql(
              tab,
            )}) THEN ${tab}::text`,
        ),
        " ",
      )} END AS tab,
      count(*)::int AS total
    FROM "Reservation" r
    WHERE r."coachId" = ${coachId}
      AND r."status"::text IN (${Prisma.join(
        myReservationTabs.map((tab) => tabStatusesSql(tab)),
        ", ",
      )})
    GROUP BY 1
  `);
  const counts: MyReservationCounts = { current: 0, past: 0 };
  for (const { tab, total } of rows) {
    counts[tab] = total;
  }
  return counts;
}

// The coach's own reservations, most recent first, one page at a time.
export async function readMyReservationsPages(
  client: Client,
  { coachId }: { coachId: string },
  filters: MyReservationFilters,
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageBatch<MyReservation>> {
  const take = pageSize * pageCount;
  const ids = await readMyReservationIdRows(
    client,
    { coachId },
    filters,
    cursor,
    readLimit(take),
  );
  const rows = await client.reservation.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: myReservationSelect,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [
    row.createdAt,
  ]);
  return {
    items: page.items.flatMap(({ id }) => {
      const row = byId.get(id);
      return row ? [toMyReservation(row)] : [];
    }),
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

// --- The home screen --------------------------------------------------------

// What the coach still has to act on: a reservation waiting for its handout or
// for its return. A returned or cancelled one is history and stays on the
// reservations screen (docs/GLOSSARY.md, reservation life cycle).
const inProgressStatuses: ReservationStatus[] = ["RESERVED", "CHECKED_OUT"];

export type MyReservationsHome = {
  // How many of the coach's reservations are in progress.
  inProgress: number;
  // The most recent of them, for the cards under « Mes réservations ».
  items: MyReservation[];
};

// The home screen's own read: only the signed-in coach's reservations, only
// the ones still in progress, most recent first. The count and the cards come
// from one query shape, which the partial index
// Reservation_home_in_progress_idx serves.
export async function readMyReservationsHome(
  client: Client,
  { coachId }: { coachId: string },
  take = 3,
): Promise<MyReservationsHome> {
  const where = { coachId, status: { in: inProgressStatuses } };
  const [inProgress, rows] = await Promise.all([
    client.reservation.count({ where }),
    client.reservation.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      select: myReservationSelect,
    }),
  ]);
  return { inProgress, items: rows.map(toMyReservation) };
}

export type CancelMyReservationResult = StatusRefusal | { status: "cancelled" };

// Cancelling is allowed even once booking has closed
// (docs/DECISIONS.md, 010): the window is not read here.
export async function cancelMyReservation(
  client: Client,
  { coachId, reservationId }: { coachId: string; reservationId: string },
): Promise<CancelMyReservationResult> {
  // Stock rule 6: the reservation row is updated first, conditional on the
  // status the coach sees, which locks it. A second cancel, or a checkout
  // that lands first, matches no row and never touches stock. The database's
  // clock stamps the date, as everywhere here.
  const taken = await client.$executeRaw`
    UPDATE "Reservation"
    SET "status" = 'CANCELLED', "cancelledAt" = now(), "updatedAt" = now()
    WHERE "id" = ${reservationId} AND "coachId" = ${coachId}
      AND "status" = 'RESERVED'`;
  if (taken === 0) {
    return refusalOf(client, { coachId, reservationId });
  }

  await restoreReservationStock(client, reservationId);
  return { status: "cancelled" };
}

export type RemoveMyLineResult =
  | StatusRefusal
  // The line had already been removed. Its stock was restored then, and is
  // not restored again (stock rule 6).
  | { status: "already-removed" }
  // The reservation is the coach's and RESERVED, but the line is not one
  // of its lines: a stale page, or a crafted call. It names the line, not
  // the reservation.
  | { status: "line-not-found" }
  // cancelled: the line was the last open one, and removing it cancelled the
  // reservation (stock rule 7).
  | { status: "removed"; cancelled: boolean };

export async function removeMyReservationLine(
  client: Client,
  {
    coachId,
    reservationId,
    lineId,
  }: { coachId: string; reservationId: string; lineId: string },
): Promise<RemoveMyLineResult> {
  // Stock rule 6: the reservation row first, with the expected status in the
  // condition. The row's own fields do not change: this only takes the lock,
  // so a refusal that follows changes nothing, not even "updatedAt". A
  // cancellation or a checkout that started meanwhile matches no row once
  // this transaction holds the lock.
  const held = await client.$queryRaw<{ held: number }[]>`
    SELECT 1 AS held
    FROM "Reservation"
    WHERE "id" = ${reservationId} AND "coachId" = ${coachId}
      AND "status" = 'RESERVED'
    FOR UPDATE`;
  if (held.length === 0) {
    return refusalOf(client, { coachId, reservationId });
  }

  // The line's own condition keeps a second removal of the same line from
  // restoring its stock twice (stock rule 6). Lines are removed only while
  // RESERVED (docs/DECISIONS.md, 028): the reservation lock above already
  // guaranteed that.
  const removed = await client.$executeRaw`
    UPDATE "ReservationLine"
    SET "removedAt" = now()
    WHERE "id" = ${lineId} AND "reservationId" = ${reservationId}
      AND "removedAt" IS NULL`;
  if (removed === 0) {
    const line = await client.reservationLine.findFirst({
      where: { id: lineId, reservationId },
      select: { id: true },
    });
    return line ? { status: "already-removed" } : { status: "line-not-found" };
  }

  // The removal is real from here, and only now does the row's clock move:
  // the refused paths above leave "updatedAt" alone.
  await client.$executeRaw`
    UPDATE "Reservation"
    SET "updatedAt" = now()
    WHERE "id" = ${reservationId}`;

  // Stock rule 7: the quantity goes back. A relative update, never a read
  // written back (stock rule 2).
  const line = await client.reservationLine.findUniqueOrThrow({
    where: { id: lineId },
    select: { variantId: true, quantity: true },
  });
  await restoreStock(client, [
    { variantId: line.variantId, quantity: line.quantity },
  ]);

  // Removing the last open line cancels the reservation (stock rule 7). The
  // row is held by this transaction: the status condition stays as a guard,
  // not as the lock.
  const openLeft = await client.reservationLine.count({
    where: { reservationId, removedAt: null },
  });
  if (openLeft > 0) {
    return { status: "removed", cancelled: false };
  }
  await client.$executeRaw`
    UPDATE "Reservation"
    SET "status" = 'CANCELLED', "cancelledAt" = now(), "updatedAt" = now()
    WHERE "id" = ${reservationId} AND "status" = 'RESERVED'`;
  return { status: "removed", cancelled: true };
}

export type ChangeMyLineResult =
  | StatusRefusal
  // The line had already been removed: its quantity cannot change.
  | { status: "already-removed" }
  // The reservation is the coach's and RESERVED, but the line is not one
  // of its lines: a stale page, or a crafted call. It names the line, not
  // the reservation.
  | { status: "line-not-found" }
  // The quantity asked for is the one the line already holds: nothing
  // changed, and no stock moved.
  | { status: "unchanged" }
  // Raising re-books the difference, under the same rules as a confirmation
  // (docs/DECISIONS.md, 062). Each refusal below says which check failed,
  // and nothing changed: booking is not open any more, the team is not the
  // coach's any more or is deactivated, the article is archived, or the
  // stock is short.
  | { status: "window-closed" }
  | { status: "team-unavailable" }
  | { status: "archived" }
  | { status: "short" }
  | { status: "changed" };

export async function changeMyReservationLine(
  client: Client,
  {
    coachId,
    reservationId,
    lineId,
    quantity,
  }: {
    coachId: string;
    reservationId: string;
    lineId: string;
    // The new quantity of the line, at least 1: the actions validate it
    // with the same schema as the form.
    quantity: number;
  },
): Promise<ChangeMyLineResult> {
  // Stock rule 6: the reservation row first, with the expected status in
  // the condition, which locks it. A cancellation, a checkout or another
  // change that started meanwhile matches no row once this transaction
  // holds the lock.
  const [held] = await client.$queryRaw<{ teamId: string }[]>`
    SELECT "teamId" AS "teamId"
    FROM "Reservation"
    WHERE "id" = ${reservationId} AND "coachId" = ${coachId}
      AND "status" = 'RESERVED'
    FOR UPDATE`;
  if (!held) {
    return refusalOf(client, { coachId, reservationId });
  }

  // Only a line that is still open can change. A removed line is history,
  // and a line of another reservation is not this one's.
  const line = await client.reservationLine.findFirst({
    where: { id: lineId, reservationId, removedAt: null },
    select: { variantId: true, quantity: true },
  });
  if (!line) {
    const known = await client.reservationLine.findFirst({
      where: { id: lineId, reservationId },
      select: { id: true },
    });
    return known ? { status: "already-removed" } : { status: "line-not-found" };
  }

  if (quantity === line.quantity) {
    return { status: "unchanged" };
  }

  // Raising re-books the difference, so it meets the confirmation's own
  // checks, inside the transaction that already holds the reservation
  // (docs/DECISIONS.md, 062). Lowering needs none of them: it only gives
  // pieces back, like cancelling (010).
  if (quantity > line.quantity) {
    // The team must still be the coach's own and still active, as when the
    // reservation was confirmed: its row is locked FOR SHARE, so a
    // deactivation waits for this change (docs/DECISIONS.md, 034).
    const [team] = await client.$queryRaw<{ name: string }[]>`
      SELECT "t"."name" AS "name"
      FROM "Team" "t"
      JOIN "_CoachTeams" "ct" ON "ct"."A" = "t"."id"
      WHERE "t"."id" = ${held.teamId} AND "ct"."B" = ${coachId}
        AND "t"."deactivatedAt" IS NULL
      FOR SHARE OF "t"`;
    if (!team) {
      return { status: "team-unavailable" };
    }

    // Booking must be open, read under lock as a confirmation reads it: an
    // admin closing booking waits for this change.
    const window = await bookingWindowStatus(client, { lock: true });
    if (window.state !== "open") {
      return { status: "window-closed" };
    }

    // The model row is locked FOR SHARE before the stock update and stays
    // locked until the transaction ends, as in a confirmation's line: an
    // archive waits, and a raise that waited for another transaction still
    // sees the model as it was (docs/DECISIONS.md, 028).
    const [row] = await client.$queryRaw<
      { archivedAt: Date | null; modelArchivedAt: Date | null }[]
    >`
      SELECT "v"."archivedAt" AS "archivedAt",
        "m"."archivedAt" AS "modelArchivedAt"
      FROM "ArticleVariant" "v"
      JOIN "ArticleModel" "m" ON "m"."id" = "v"."articleModelId"
      WHERE "v"."id" = ${line.variantId}
      FOR SHARE OF "m"`;
    if (!row) {
      // A line points at a variant that exists: a missing row means the
      // data was changed by hand, which no coach's request answers.
      throw new Error("The line's variant is missing");
    }

    // The difference is a conditional decrement, never a read written back
    // (stock rule 2): each pass is one decision, the update authoritative,
    // re-checking stock and archive under its own lock, whatever the read
    // above saw. As in a confirmation's line (`bookLine` in confirmation.ts;
    // docs/DECISIONS.md, 062), a failed decrement is tried again, a bounded
    // number of times.
    const difference = quantity - line.quantity;
    for (let attempt = 0; ; attempt += 1) {
      const taken = await client.variant.updateMany({
        where: {
          id: line.variantId,
          availableQty: { gte: difference },
          archivedAt: null,
          articleModel: { archivedAt: null },
        },
        data: { availableQty: { decrement: difference } },
      });
      if (taken.count === 1) {
        break;
      }

      // Not booked: say why, from the row the failed update left. The
      // variant can have been archived since the read above, but the model
      // cannot, because this transaction holds its FOR SHARE.
      const [left] = await client.$queryRaw<
        { availableQty: number; archivedAt: Date | null }[]
      >`
        SELECT "availableQty", "archivedAt" FROM "ArticleVariant"
        WHERE "id" = ${line.variantId}`;
      if (left && (left.archivedAt !== null || row.modelArchivedAt !== null)) {
        return { status: "archived" };
      }
      if (left && left.availableQty >= difference && attempt < 2) {
        // This re-read is a new statement, so under READ COMMITTED it can
        // see stock an admin added and committed after the failed
        // decrement: a single pass would answer "short" while the stock now
        // covers the difference. The decrement decides again, a bounded
        // number of times.
        continue;
      }
      return { status: "short" };
    }
  } else {
    // The difference goes back (stock rule 7): a relative increment, never
    // a read written back (stock rule 2).
    await restoreStock(client, [
      { variantId: line.variantId, quantity: line.quantity - quantity },
    ]);
  }

  // The change is real from here, and only now do the rows' clocks move:
  // the refused paths above leave them alone. The reservation lock keeps
  // every other writer out, so the line's own condition is a guard, not
  // the lock.
  await client.$executeRaw`
    UPDATE "ReservationLine"
    SET "quantity" = ${quantity}
    WHERE "id" = ${lineId} AND "removedAt" IS NULL`;
  await client.$executeRaw`
    UPDATE "Reservation"
    SET "updatedAt" = now()
    WHERE "id" = ${reservationId}`;
  return { status: "changed" };
}

// Why a conditional update on a reservation matched no row: another coach's
// reservation, or none, says "not found"; the coach's own says that it is not
// RESERVED any more. The row is not locked here: this only names a refusal
// for a change that has already been refused.
async function refusalOf(
  client: Client,
  { coachId, reservationId }: { coachId: string; reservationId: string },
): Promise<StatusRefusal> {
  const reservation = await client.reservation.findFirst({
    where: { id: reservationId, coachId },
    select: { status: true },
  });
  return reservation ? { status: "not-reserved" } : { status: "not-found" };
}
