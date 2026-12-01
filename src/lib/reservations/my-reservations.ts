// The coach's own reservations: what the list shows, and what frees stock
// again before checkout ("Stock rules" in docs/TECHNICAL_PLAN.md;
// docs/DECISIONS.md, 010 and 028). Server only. The Server Actions check the
// session, the role and validate the input before calling these functions,
// and wrap each call in one transaction (stock rule 6).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ReservationStatus } from "@/generated/prisma/enums";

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
  cancelledAt: Date | null;
  lines: MyReservationLine[];
};

// What the coach may act on: only their own reservations, only while
// RESERVED, and only lines that are still open. Everything else is history.
export async function listMyReservations(
  client: Client,
  { coachId }: { coachId: string },
): Promise<MyReservation[]> {
  const reservations = await client.reservation.findMany({
    where: { coachId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      teamName: true,
      createdAt: true,
      cancelledAt: true,
      lines: {
        // The same order as the catalogue (src/lib/catalogue/
        // catalogue-browse.ts): by model, then by the variant's sort
        // order. The label is only the last tiebreaker, because as text
        // « 10 ans » sorts before « 8 ans ».
        orderBy: [
          { variant: { costumeModel: { name: "asc" } } },
          { variant: { sortOrder: "asc" } },
          { variant: { label: "asc" } },
        ],
        select: {
          id: true,
          variantId: true,
          quantity: true,
          removedAt: true,
          variant: {
            select: { label: true, costumeModel: { select: { name: true } } },
          },
        },
      },
    },
  });
  return reservations.map(({ lines, ...reservation }) => ({
    ...reservation,
    lines: lines.map(({ variant, ...line }) => ({
      ...line,
      costumeModelName: variant.costumeModel.name,
      label: variant.label,
    })),
  }));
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

  await restoreOpenLines(client, reservationId);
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

// What the open lines took goes back (stock rule 7). The caller holds the
// reservation lock, so this list is stable while it runs. Stock rule 4: one
// order for every stock change, by variant id.
async function restoreOpenLines(client: Client, reservationId: string) {
  const lines = await client.reservationLine.findMany({
    where: { reservationId, removedAt: null },
    select: { variantId: true, quantity: true },
  });
  await restoreStock(client, lines);
}

async function restoreStock(
  client: Client,
  lines: { variantId: string; quantity: number }[],
) {
  const ordered = [...lines].sort((a, b) =>
    a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0,
  );
  for (const { variantId, quantity } of ordered) {
    await client.variant.update({
      where: { id: variantId },
      data: { availableQty: { increment: quantity } },
    });
  }
}
