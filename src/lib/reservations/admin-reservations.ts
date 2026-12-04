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
import { groupReservationsByCoach } from "@/lib/reservations/admin-reservation-groups";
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
  lines: AdminReservationLine[];
};

// What the admin list shows: the reservations of one coach, under their name.
export type AdminCoachGroup = {
  coachId: string;
  coachName: string;
  coachRole: Role;
  // Same as AdminReservation.coachTeams: every team, deactivated ones marked.
  coachTeams: PersonTeam[];
  reservations: AdminReservation[];
};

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

export {
  groupReservationsByCoach,
  groupReservationsByPage,
} from "@/lib/reservations/admin-reservation-groups";

// Searches the coach's name, the team or show, and the costume names of the
// lines. Case is ignored, as a phone types it.
export async function listAdminReservations(
  client: Client,
  {
    status,
    search,
    teamId = null,
  }: {
    status: ReservationStatus | null;
    search: string;
    teamId?: string | null;
  },
): Promise<AdminCoachGroup[]> {
  const term = search.trim();
  const where: Prisma.ReservationWhereInput = {};
  if (status !== null) {
    where.status = status;
  }
  if (teamId !== null) {
    where.teamId = teamId;
  }
  if (term !== "") {
    where.OR = [
      { teamName: { contains: term, mode: "insensitive" } },
      { coach: { name: { contains: term, mode: "insensitive" } } },
      {
        lines: {
          some: {
            // A removed line is struck through on the handout: searching its
            // costume must not send the admin to a team that will not get it.
            removedAt: null,
            variant: {
              costumeModel: {
                name: { contains: term, mode: "insensitive" },
              },
            },
          },
        },
      },
    ];
  }
  const rows = await client.reservation.findMany({
    where,
    orderBy: [
      { coach: { name: "asc" } },
      { teamName: "asc" },
      { createdAt: "desc" },
    ],
    select: reservationSelect,
  });
  return groupReservationsByCoach(rows.map(toAdminReservation));
}

type ReservationIdRow = { id: string; createdAt: Date };

// The page's ids, most recent first. The search goes through the same
// unaccented name key as every other list (docs/DECISIONS.md, 048), so typing
// « eleonore » finds « Éléonore ».
async function readAdminReservationIdRows(
  client: Client,
  filters: AdminReservationFilters,
  cursor: PageCursor | null,
  take: number,
) {
  const conditions: Prisma.Sql[] = [];
  if (filters.status !== null) {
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
  if (cursor !== null) {
    const key = cursor.key[0];
    const createdAt = key instanceof Date ? key : new Date(String(key));
    conditions.push(Prisma.sql`(
      r."createdAt" < ${createdAt}
      OR (r."createdAt" = ${createdAt} AND r."id" < ${cursor.id})
    )`);
  }
  const where =
    conditions.length === 0
      ? Prisma.empty
      : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
  return client.$queryRaw<ReservationIdRow[]>(Prisma.sql`
    SELECT r."id", r."createdAt"
    FROM "Reservation" r
    JOIN "User" u ON u."id" = r."coachId"
    ${where}
    ORDER BY r."createdAt" DESC, r."id" DESC
    LIMIT ${take}
  `);
}

// The reservations, most recent first, one page at a time. The page groups
// them by coach as the screen shows them; a coach whose reservations cross a
// page boundary is grouped again on the next page.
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

export type CheckOutReservationResult =
  | StatusRefusal
  | { status: "checked-out" };

// Stock rule 6: the status change names the status it expects, which locks the
// reservation row. The database's clock stamps the date and the signed-in
// admin is recorded, as everywhere here.
export async function checkOutReservation(
  client: Client,
  { reservationId, adminId }: { reservationId: string; adminId: string },
): Promise<CheckOutReservationResult> {
  const changed = await client.$executeRaw`
    UPDATE "Reservation"
    SET "status" = 'CHECKED_OUT', "checkedOutAt" = now(),
        "checkedOutById" = ${adminId}, "updatedAt" = now()
    WHERE "id" = ${reservationId} AND "status" = 'RESERVED'`;
  if (changed === 0) {
    return statusRefusalOf(client, reservationId);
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

// Why a conditional update on a reservation matched no row. The row is not
// locked here: this only names a refusal for a change that has already been
// refused.
async function statusRefusalOf(
  client: Client,
  reservationId: string,
): Promise<StatusRefusal> {
  const reservation = await client.reservation.findUnique({
    where: { id: reservationId },
    select: { status: true },
  });
  return reservation ? { status: "not-reserved" } : { status: "not-found" };
}
