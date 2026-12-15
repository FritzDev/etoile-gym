// The admin's view of every reservation: finding what a team booked at the
// handout, checking out and cancelling ("Stock rules" in
// docs/TECHNICAL_PLAN.md; docs/DECISIONS.md, 010 and 028). Server only. The
// Server Actions check the session, the role and validate the input before
// calling these functions, and wrap each change in one transaction (stock rule
// 6).
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { ReservationStatus, Role } from "@/generated/prisma/enums";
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
import { byTeamName, type PersonTeam } from "@/lib/core/people";
import { reservationStatusSchema } from "@/lib/reservations/admin-reservation-schemas";
import { restoreReservationStock } from "@/lib/reservations/reservation-stock";

type Client = PrismaClient | Prisma.TransactionClient;

export type AdminReservationLine = {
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

export type AdminReservation = {
  id: string;
  status: ReservationStatus;
  teamName: string;
  // When the reservation was confirmed.
  createdAt: Date;
  cancelledAt: Date | null;
  checkedOutAt: Date | null;
  // The admin who recorded the handout, once it happened.
  checkedOutByName: string | null;
  returnedAt: Date | null;
  // The admin who recorded the return, once it happened.
  returnedByName: string | null;
  coachId: string;
  coachName: string;
  // The person shown with the reservation: their role and all their teams, each
  // marked `deactivated`, read with the row so no screen asks again per coach.
  // Only PersonSummary hides the deactivated ones, through activeTeams
  // (docs/DECISIONS.md, 042).
  coachRole: Role;
  coachTeams: PersonTeam[];
  // The reservation's own last change, sent back by the handout screen: a
  // coach's line change that landed meanwhile (a removed line, or another
  // quantity) moves it, so the checkout is refused as stale instead of
  // handing out what the old page said (docs/DECISIONS.md, 065).
  updatedAt: Date;
  lines: AdminReservationLine[];
};

// How many reservations hold each status, for the list's status chips. The
// counts follow the search and the team filter, and ignore the status one, so
// every chip can say what choosing it would show.
export type AdminReservationStatusCounts = Record<ReservationStatus, number>;

export type AdminReservationFilters = {
  // null is every status.
  status: ReservationStatus | null;
  search: string;
  // null is every team. A reservation keeps the team name it booked for.
  teamId: string | null;
};

export type AdminReservationFiltersInput = {
  [key: string]: string | string[] | undefined;
};

// The handout is the reason the screen exists: it opens on what is still to
// give. "all" and an unknown value are both answered explicitly, because a
// link shared with an old status must still open the list.
export const defaultAdminReservationStatus: ReservationStatus = "RESERVED";

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseAdminReservationFilters(
  input: AdminReservationFiltersInput,
): AdminReservationFilters {
  const rawStatus = firstValue(input.status);
  const parsed = reservationStatusSchema.safeParse(rawStatus);
  const teamId = firstValue(input.team);
  return {
    status:
      rawStatus === "all"
        ? null
        : parsed.success
          ? parsed.data
          : defaultAdminReservationStatus,
    search: parseListSearch(input.q),
    teamId: teamId === undefined || teamId === "" ? null : teamId,
  };
}

export function hasActiveAdminFilters(filters: AdminReservationFilters) {
  return (
    filters.status !== defaultAdminReservationStatus ||
    filters.search !== "" ||
    filters.teamId !== null
  );
}

// What an empty list says: nobody booked anything, no reservation is left with
// the status the screen opens on while another status holds some (the admin
// set no filter, so telling them to change one would be wrong), or none match
// the search and team.
export type AdminReservationsEmpty = "none" | "other-statuses" | "filtered";

export function readAdminReservationsEmpty(
  filters: AdminReservationFilters,
  counts: AdminReservationStatusCounts,
): AdminReservationsEmpty {
  if (filters.search !== "" || filters.teamId !== null) {
    return "filtered";
  }
  const total =
    counts.RESERVED + counts.CHECKED_OUT + counts.RETURNED + counts.CANCELLED;
  if (total === 0) {
    return "none";
  }
  if (
    filters.status === defaultAdminReservationStatus &&
    counts[defaultAdminReservationStatus] === 0
  ) {
    return "other-statuses";
  }
  return "filtered";
}

// The same line order as the coach's list and the catalogue (docs/DECISIONS.md,
// 028; docs/lessons-learned.md, L25): by model, then by the variant's sort
// order. The database cannot rank a derived label, so toAdminReservation
// finishes the order; the stored value's text order is never used.
const lineSelect = {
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
} satisfies Prisma.ReservationLineSelect;

const reservationSelect = {
  id: true,
  status: true,
  teamName: true,
  createdAt: true,
  cancelledAt: true,
  checkedOutAt: true,
  returnedAt: true,
  updatedAt: true,
  coach: {
    select: {
      id: true,
      name: true,
      role: true,
      // All the coach's teams are read, deactivated ones too: the row says which
      // are active, and activeTeams decides what is shown beside a person. A
      // deactivated team stays on the account form, not here.
      teams: {
        select: { id: true, name: true, deactivatedAt: true },
      },
    },
  },
  checkedOutBy: { select: { name: true } },
  returnedBy: { select: { name: true } },
  lines: {
    orderBy: [
      { variant: { costumeModel: { name: "asc" } } },
      { variant: { sortOrder: "asc" } },
    ],
    select: lineSelect,
  },
} satisfies Prisma.ReservationSelect;

type StoredReservation = Prisma.ReservationGetPayload<{
  select: typeof reservationSelect;
}>;

function toAdminReservation(row: StoredReservation): AdminReservation {
  const { coach, checkedOutBy, returnedBy, lines, ...reservation } = row;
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
    coachId: coach.id,
    coachName: coach.name,
    coachRole: coach.role,
    coachTeams: byTeamName(
      coach.teams.map(({ id, name, deactivatedAt }) => ({
        id,
        name,
        deactivated: deactivatedAt !== null,
      })),
    ),
    checkedOutByName: checkedOutBy?.name ?? null,
    returnedByName: returnedBy?.name ?? null,
    lines: labelled.map(({ line: { variant, ...line }, label }) => ({
      ...line,
      costumeModelName: variant.costumeModel.name,
      label,
    })),
  };
}

type ReservationIdRow = { id: string; createdAt: Date };

// The filters as SQL, for the list's ids and its status counts. The count
// leaves the status condition out: a chip says what choosing it would show.
function adminReservationConditions(
  filters: AdminReservationFilters,
  { withStatus = true }: { withStatus?: boolean } = {},
) {
  const conditions: Prisma.Sql[] = [];
  if (withStatus && filters.status !== null) {
    conditions.push(Prisma.sql`r."status"::text = ${filters.status}`);
  }
  if (filters.teamId !== null) {
    conditions.push(Prisma.sql`r."teamId" = ${filters.teamId}`);
  }
  if (filters.search !== "") {
    conditions.push(Prisma.sql`(
      strpos(
        public."catalogue_name_key"(r."teamName"),
        public."catalogue_name_key"(${filters.search})
      ) > 0
      OR strpos(
        public."catalogue_name_key"(u."name"),
        public."catalogue_name_key"(${filters.search})
      ) > 0
      OR EXISTS (
        SELECT 1
        FROM "ReservationLine" sl
        JOIN "Variant" sv ON sv."id" = sl."variantId"
        JOIN "CostumeModel" sm ON sm."id" = sv."costumeModelId"
        WHERE sl."reservationId" = r."id" AND sl."removedAt" IS NULL
          AND strpos(
            public."catalogue_name_key"(sm."name"),
            public."catalogue_name_key"(${filters.search})
          ) > 0
      )
    )`);
  }
  return conditions;
}

// The page's ids, most recent first. The search goes through the same
// unaccented name key as every other list (docs/DECISIONS.md, 048), so typing
// « eleonore » finds « Éléonore ».
async function readAdminReservationIdRows(
  client: Client,
  filters: AdminReservationFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions = adminReservationConditions(filters);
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
  const where =
    conditions.length === 0
      ? Prisma.empty
      : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
  // The date is read as a UTC timestamp: PostgreSQL renders timestamptz in
  // the session's TimeZone, and the driver adapter reads that wall clock as
  // UTC, which would shift the next cursor on a non-UTC session.
  return client.$queryRaw<ReservationIdRow[]>(Prisma.sql`
    SELECT r."id", r."createdAt" AT TIME ZONE 'UTC' AS "createdAt"
    FROM "Reservation" r
    JOIN "User" u ON u."id" = r."coachId"
    ${where}
    ORDER BY r."createdAt" DESC, r."id" DESC
    LIMIT ${take}
  `);
}

// The reservations, most recent first, one page at a time, as the table and
// the phone cards show them.
export async function readAdminReservationsPages(
  client: Client,
  filters: AdminReservationFilters,
  pageCount = 1,
  cursor: PageCursor | null = null,
  pageSize: number = defaultPageSize,
): Promise<PageBatch<AdminReservation>> {
  const take = pageSize * pageCount;
  const ids = await readAdminReservationIdRows(
    client,
    filters,
    cursor,
    readLimit(take),
  );
  const rows = await client.reservation.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    select: reservationSelect,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const page = takePageBatch(ids, pageSize, pageCount, (row) => [
    row.createdAt,
  ]);
  return {
    items: page.items.flatMap(({ id }) => {
      const row = byId.get(id);
      return row ? [toAdminReservation(row)] : [];
    }),
    nextCursor: page.nextCursor,
    pages: page.pages,
  };
}

// How many reservations hold each status under the list's search and team
// filter, for its chips. The status filter is deliberately left out: each chip
// says what choosing it would show.
export async function countAdminReservations(
  client: Client,
  filters: AdminReservationFilters,
): Promise<AdminReservationStatusCounts> {
  const conditions = adminReservationConditions(filters, {
    withStatus: false,
  });
  const where =
    conditions.length === 0
      ? Prisma.empty
      : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
  const rows = await client.$queryRaw<
    { status: ReservationStatus; count: number }[]
  >(Prisma.sql`
    SELECT r."status"::text AS status, COUNT(*)::int AS count
    FROM "Reservation" r
    JOIN "User" u ON u."id" = r."coachId"
    ${where}
    GROUP BY r."status"
  `);
  const counts: AdminReservationStatusCounts = {
    RESERVED: 0,
    CHECKED_OUT: 0,
    RETURNED: 0,
    CANCELLED: 0,
  };
  for (const row of rows) {
    counts[row.status] = Number(row.count);
  }
  return counts;
}

// One reservation, for the handout screen. An unknown id has no page.
export async function readAdminReservation(
  client: Client,
  reservationId: string,
): Promise<AdminReservation | null> {
  const row = await client.reservation.findUnique({
    where: { id: reservationId },
    select: reservationSelect,
  });
  return row ? toAdminReservation(row) : null;
}

// What a refusal names, when a conditional update on a reservation matched no
// row.
export type StatusRefusal =
  // No reservation has that id.
  | { status: "not-found" }
  // The reservation is not RESERVED any more: cancelled, checked out or
  // returned. Another admin changed it meanwhile: nothing changed here.
  | { status: "not-reserved" };

// Why a checkout matched no row. Beyond the status refusals, the reservation
// can still be RESERVED but have changed since the page the admin acts from
// was read: a coach removed a line or changed a quantity, which keeps it
// RESERVED (docs/DECISIONS.md, 010 and 062). The lines on the old page are
// not the ones the database holds, so the return would compare against the
// wrong quantity: the checkout is refused as stale and the admin reloads
// (docs/DECISIONS.md, 065).
export type CheckOutRefusal =
  | StatusRefusal
  // The reservation is RESERVED but its version is not the one the handout
  // screen showed.
  | { status: "stale" };

export type CheckOutReservationResult =
  | CheckOutRefusal
  | { status: "checked-out" };

// Stock rule 6: the status change names the status it expects and the version
// the handout screen showed, which locks the reservation row: a coach's line
// change that landed meanwhile moved "updatedAt", so the update matches no
// row instead of handing out the old page's lines (docs/DECISIONS.md, 065).
// A cancellation or a checkout that lands first matches no row either, and
// never touches stock. The database's clock stamps the date and the signed-in
// admin is recorded, as everywhere here.
export async function checkOutReservation(
  client: Client,
  {
    reservationId,
    adminId,
    version,
  }: {
    reservationId: string;
    adminId: string;
    // The reservation's "updatedAt" as the handout screen loaded it, an ISO
    // date the actions validate with their schema.
    version: string;
  },
): Promise<CheckOutReservationResult> {
  // The version is sent as the validated ISO string, with its offset kept:
  // the adapter would hand a Date to PostgreSQL as a UTC wall clock with no
  // offset, which a connection whose TimeZone is not UTC would shift and
  // never match. Cast to the column's type instead, so the comparison
  // names the same instant whatever the session's zone.
  const changed = await client.$executeRaw`
    UPDATE "Reservation"
    SET "status" = 'CHECKED_OUT', "checkedOutAt" = now(),
        "checkedOutById" = ${adminId}, "updatedAt" = now()
    WHERE "id" = ${reservationId} AND "status" = 'RESERVED'
      AND "updatedAt" = ${version}::timestamptz`;
  if (changed === 0) {
    // Name which refusal, from the row the failed update left: no row, a
    // status another admin changed, or a version the coach's own change
    // moved. The row is not locked here: this only names a refusal for a
    // change that has already been refused.
    const status = await statusOfReservation(client, reservationId);
    if (status === null) {
      return { status: "not-found" };
    }
    return status === "RESERVED"
      ? { status: "stale" }
      : { status: "not-reserved" };
  }
  return { status: "checked-out" };
}

export type CancelReservationResult = StatusRefusal | { status: "cancelled" };

// Stock rule 6: the reservation row is updated first, conditional on
// RESERVED, which locks it. A cancellation or a checkout that lands first
// matches no row and never touches stock. Stock rule 7 then puts the open
// lines' quantity back.
export async function cancelReservation(
  client: Client,
  { reservationId }: { reservationId: string },
): Promise<CancelReservationResult> {
  const changed = await client.$executeRaw`
    UPDATE "Reservation"
    SET "status" = 'CANCELLED', "cancelledAt" = now(), "updatedAt" = now()
    WHERE "id" = ${reservationId} AND "status" = 'RESERVED'`;
  if (changed === 0) {
    return statusRefusalOf(client, reservationId);
  }

  await restoreReservationStock(client, reservationId);
  return { status: "cancelled" };
}

// Why a conditional update on a reservation matched no row, read from the
// row it left. The row is not locked here: this only names a refusal for a
// change that has already been refused.
async function statusRefusalOf(
  client: Client,
  reservationId: string,
): Promise<StatusRefusal> {
  const status = await statusOfReservation(client, reservationId);
  return status === null ? { status: "not-found" } : { status: "not-reserved" };
}

// The status the failed update left on the row, or null when no row has
// that id: the one lookup every refusal names its answer from.
async function statusOfReservation(
  client: Client,
  reservationId: string,
): Promise<ReservationStatus | null> {
  const reservation = await client.reservation.findUnique({
    where: { id: reservationId },
    select: { status: true },
  });
  return reservation?.status ?? null;
}
