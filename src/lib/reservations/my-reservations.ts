// The coach's own reservations: what the list shows, and what frees stock
// again before checkout ("Stock rules" in docs/TECHNICAL_PLAN.md;
// docs/DECISIONS.md, 010 and 028). Server only. The Server Actions check the
// session, the role and validate the input before calling these functions,
// and wrap each call in one transaction (stock rule 6).
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { ReservationStatus } from "@/generated/prisma/enums";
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
  parseListSearch,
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
  costumeModelName: string;
  label: string;
};

export type MyReservation = {
  id: string;
  status: ReservationStatus;
  teamName: string;
  // When the reservation was confirmed.
  createdAt: Date;
  // When the costumes were handed out.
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
      { variant: { costumeModel: { name: "asc" } } },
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
          costumeModel: { select: { name: true } },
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
      a.line.variant.costumeModel.name.localeCompare(
        b.line.variant.costumeModel.name,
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
      costumeModelName: variant.costumeModel.name,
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

export type MyReservationFilters = {
  tab: MyReservationTab;
  search: string;
};

export type MyReservationFiltersInput = {
  [key: string]: string | string[] | undefined;
};

export function parseMyReservationFilters(
  input: MyReservationFiltersInput,
): MyReservationFilters {
  return {
    tab: firstListValue(input.tab) === "past" ? "past" : "current",
    search: parseListSearch(input.q),
  };
}

type MyReservationIdRow = { id: string; createdAt: Date };

// The search goes through the same unaccented name key as every other list
// (docs/DECISIONS.md, 048), so typing « eleonore » finds « Éléonore ».
function myReservationSearchCondition(search: string) {
  return Prisma.sql`(
    strpos(
      public."catalogue_name_key"(r."teamName"),
      public."catalogue_name_key"(${search})
    ) > 0
    OR EXISTS (
      SELECT 1
      FROM "ReservationLine" sl
      JOIN "Variant" sv ON sv."id" = sl."variantId"
      JOIN "CostumeModel" sm ON sm."id" = sv."costumeModelId"
      WHERE sl."reservationId" = r."id" AND sl."removedAt" IS NULL
        AND strpos(
          public."catalogue_name_key"(sm."name"),
          public."catalogue_name_key"(${search})
        ) > 0
    )
  )`;
}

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
  if (filters.search !== "") {
    conditions.push(myReservationSearchCondition(filters.search));
  }
  if (cursor !== null) {
    const key = cursor.key[0];
    const createdAt = key instanceof Date ? key : new Date(String(key));
    conditions.push(Prisma.sql`(
      r."createdAt" < ${createdAt}
      OR (r."createdAt" = ${createdAt} AND r."id" < ${cursor.id})
    )`);
  }
  return client.$queryRaw<MyReservationIdRow[]>(Prisma.sql`
    SELECT r."id", r."createdAt"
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
// its own count query, and the search narrows both tabs so their numbers always
// agree with the cards each one shows. A status that belongs to no tab is not
// counted, exactly as the list does not show it.
export async function countMyReservations(
  client: Client,
  { coachId }: { coachId: string },
  search = "",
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
      ${
        search === ""
          ? Prisma.empty
          : Prisma.sql`AND ${myReservationSearchCondition(search)}`
      }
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
