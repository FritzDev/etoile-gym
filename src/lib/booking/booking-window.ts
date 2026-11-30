// The booking window: when new reservations are accepted (docs/TECHNICAL_PLAN.md,
// "Data model"; docs/DECISIONS.md, 011 and 028). Server only. The Server Actions
// check the session, the role and validate the input before calling these
// functions.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

type Client = PrismaClient | Prisma.TransactionClient;

export type BookingWindow = {
  opensAt: Date;
  closesAt: Date;
  // Set while an admin has closed booking by hand.
  closedAt: Date | null;
};

export type BookingWindowStatus =
  | { state: "not-configured"; window: null }
  | {
      state: "not-open" | "open" | "closed";
      window: BookingWindow;
    };

type WindowRow = {
  opensAt: Date;
  closesAt: Date;
  closedAt: Date | null;
  started: boolean;
  open: boolean;
};

// The one decision: is booking open now? It uses the database's clock, never
// the phone's, and it works with the client or with a transaction. The row is
// locked FOR SHARE, so an admin's change waits while a confirmation transaction
// holds it, and several confirmations may read it at the same time.
//
// Inside a transaction, now() is the time that transaction started.
export async function bookingWindowStatus(
  client: Client,
): Promise<BookingWindowStatus> {
  const rows = await client.$queryRaw<WindowRow[]>`
    SELECT "opensAt", "closesAt", "closedAt",
      "opensAt" <= now() AS "started",
      "closedAt" IS NULL
        AND "opensAt" <= now()
        AND now() < "closesAt" AS "open"
    FROM "BookingWindow"
    WHERE "id" = 1
    FOR SHARE`;
  const [row] = rows;
  if (!row) {
    return { state: "not-configured", window: null };
  }

  const window = {
    opensAt: row.opensAt,
    closesAt: row.closesAt,
    closedAt: row.closedAt,
  };
  if (row.closedAt !== null) {
    return { state: "closed", window };
  }
  if (!row.started) {
    return { state: "not-open", window };
  }
  return { state: row.open ? "open" : "closed", window };
}

export async function saveBookingWindow(
  client: Client,
  { opensAt, closesAt }: { opensAt: Date; closesAt: Date },
) {
  // Also enforced by the form and by a database check: the code keeps them.
  if (closesAt.getTime() <= opensAt.getTime()) {
    return { status: "period-invalid" as const };
  }
  await client.bookingWindow.upsert({
    where: { id: 1 },
    create: { opensAt, closesAt },
    update: { opensAt, closesAt },
    select: { id: true },
  });
  return { status: "saved" as const };
}

// Closing by hand keeps the dates: reopening only lifts that stop.
export async function setBookingClosed(
  client: Client,
  { closed }: { closed: boolean },
) {
  const { count } = await client.bookingWindow.updateMany({
    where: { id: 1 },
    data: { closedAt: closed ? new Date() : null },
  });
  if (count === 0) {
    return { status: "not-found" as const };
  }
  return { status: closed ? ("closed" as const) : ("reopened" as const) };
}
