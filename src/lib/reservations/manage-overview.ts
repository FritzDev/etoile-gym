// What the Gestion hub reads at a glance: the four counters, the booking
// window's state, and the reservations that still wait for an action. Server
// only. The page checks access before calling these functions; the counters are
// counted by the database, never by reading a list on screen
// (docs/DECISIONS.md, 022, 041, 044 and 055).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ReservationStatus } from "@/generated/prisma/enums";
import {
  type BookingWindowStatus,
  bookingWindowStatus,
} from "@/lib/booking/booking-window";

type Client = PrismaClient | Prisma.TransactionClient;

// How many reservations the hub lists before the admin opens the full list.
export const manageOverviewLimit = 5;

// A reservation that still waits for an action: a handout when it is RESERVED,
// a return when it is CHECKED_OUT.
export type ManageActionStatus = Extract<
  ReservationStatus,
  "RESERVED" | "CHECKED_OUT"
>;

// The four counters. `losses` counts the lines the losses list shows, so the
// counter and the list cannot disagree.
export type ManageCounters = {
  reserved: number;
  checkedOut: number;
  returned: number;
  losses: number;
};

export type ManageActionReservation = {
  id: string;
  status: ManageActionStatus;
  teamName: string;
  coachName: string;
  createdAt: Date;
  // What is still to hand out: the open lines' quantities, and the costume
  // models they belong to.
  pieces: number;
  modelCount: number;
};

export type ManageOverview = {
  counters: ManageCounters;
  toHandle: ManageActionReservation[];
  booking: BookingWindowStatus;
};

export type StatusCount = {
  status: ReservationStatus;
  count: number;
};

// The four counters from one grouped count of the reservations and one count
// of the losses. A status without a row counts as zero: a status that has
// never been used is not missing from anything.
export function countersFrom(
  statusCounts: StatusCount[],
  losses: number,
): ManageCounters {
  const countOf = (status: ReservationStatus) =>
    statusCounts.find((row) => row.status === status)?.count ?? 0;
  return {
    reserved: countOf("RESERVED"),
    checkedOut: countOf("CHECKED_OUT"),
    returned: countOf("RETURNED"),
    losses,
  };
}

// Only these two statuses still need someone to act. The type is what lets the
// screen name the action without a fallback for a status that has none.
export function isActionStatus(
  status: ReservationStatus,
): status is ManageActionStatus {
  return status === "RESERVED" || status === "CHECKED_OUT";
}

const actionReservationSelect = {
  id: true,
  status: true,
  teamName: true,
  createdAt: true,
  coach: { select: { name: true } },
  lines: {
    // A removed line is never handed out, so it has no piece to give.
    where: { removedAt: null },
    select: {
      quantity: true,
      variant: { select: { costumeModelId: true } },
    },
  },
} satisfies Prisma.ReservationSelect;

type StoredActionReservation = Prisma.ReservationGetPayload<{
  select: typeof actionReservationSelect;
}>;

// What the hub's row shows. The caller has already narrowed the status: a
// cancelled or returned reservation has no action left.
export function toManageActionReservation(
  row: Omit<StoredActionReservation, "status"> & { status: ManageActionStatus },
): ManageActionReservation {
  return {
    id: row.id,
    status: row.status,
    teamName: row.teamName,
    coachName: row.coach.name,
    createdAt: row.createdAt,
    pieces: row.lines.reduce((total, line) => total + line.quantity, 0),
    modelCount: new Set(row.lines.map(({ variant }) => variant.costumeModelId))
      .size,
  };
}

// The hub's one read. The status counters are served by
// Reservation_list_status_created_idx, and the losses count by
// ReservationLine_losses_idx, the partial index of the list
// (prisma/migrations). `limit` is the number of reservations shown; the full
// list is one link away.
export async function readManageOverview(
  client: Client,
  limit: number = manageOverviewLimit,
): Promise<ManageOverview> {
  const [grouped, losses, rows, booking] = await Promise.all([
    client.reservation.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    client.reservationLine.count({
      where: {
        removedAt: null,
        // The same rows the losses list shows: a return set a returned
        // quantity, and less came back than was booked.
        returnedQty: {
          not: null,
          lt: client.reservationLine.fields.quantity,
        },
        reservation: { status: "RETURNED" },
      },
    }),
    client.reservation.findMany({
      where: { status: { in: ["RESERVED", "CHECKED_OUT"] } },
      // The oldest wait the longest, so they come first.
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit,
      select: actionReservationSelect,
    }),
    bookingWindowStatus(client),
  ]);

  return {
    counters: countersFrom(
      grouped.map(({ status, _count }) => ({
        status,
        count: _count._all,
      })),
      losses,
    ),
    toHandle: rows.flatMap((row) =>
      isActionStatus(row.status)
        ? [toManageActionReservation({ ...row, status: row.status })]
        : [],
    ),
    booking,
  };
}
