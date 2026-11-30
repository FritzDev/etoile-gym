// The booking window: when new reservations are accepted (docs/TECHNICAL_PLAN.md,
// "Data model"; docs/DECISIONS.md, 011 and 028). Server only. The Server Actions
// check the session, the role and validate the input before calling these
// functions.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";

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
// the phone's, and it works with the client or with a transaction.
//
// A screen that only shows the decision passes no option: its SELECT must not
// lock the row, or every page view would write to the one row and wait behind
// an admin's change. A confirmation transaction that must hold the dates passes
// `lock: true`: an admin's change then waits until it ends, and several
// confirmations may read at the same time.
//
// Inside a transaction, now() is the time that transaction started.
export async function bookingWindowStatus(
  client: Client,
  { lock = false }: { lock?: boolean } = {},
): Promise<BookingWindowStatus> {
  // A lock mode is a statement, not a value: compose it, never interpolate text.
  const shareLock = lock ? Prisma.sql`FOR SHARE` : Prisma.empty;
  const rows = await client.$queryRaw<WindowRow[]>`
    SELECT "opensAt", "closesAt", "closedAt",
      "opensAt" <= now() AS "started",
      "closedAt" IS NULL
        AND "opensAt" <= now()
        AND now() < "closesAt" AS "open"
    FROM "BookingWindow"
    WHERE "id" = 1
    ${shareLock}`;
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
  // One statement, so two admins saving the first window at once cannot both
  // insert. The database's clock stamps updatedAt, as everywhere here.
  await client.$executeRaw`
    INSERT INTO "BookingWindow" ("id", "opensAt", "closesAt", "updatedAt")
    VALUES (1, ${opensAt}, ${closesAt}, now())
    ON CONFLICT ("id") DO UPDATE
      SET "opensAt" = EXCLUDED."opensAt",
          "closesAt" = EXCLUDED."closesAt",
          "updatedAt" = now()`;
  return { status: "saved" as const };
}

export type BookingClosedResult =
  | { status: "not-found" }
  | { status: "closed" }
  // booking says where the dates leave booking once the manual close is lifted:
  // open now, still to open, or over. A screen can then warn only when the
  // admin really has to change the dates.
  | { status: "reopened"; booking: "open" | "not-open" | "closed" };

// Closing by hand keeps the dates: reopening only lifts that stop. The close
// keeps the first closedAt, so a second click or a second admin does not move
// the time the screen shows. Both use the database's clock.
export async function setBookingClosed(
  client: Client,
  { closed }: { closed: boolean },
): Promise<BookingClosedResult> {
  if (closed) {
    const count = await client.$executeRaw`
      UPDATE "BookingWindow"
      SET "closedAt" = COALESCE("closedAt", now()), "updatedAt" = now()
      WHERE "id" = 1`;
    return count === 0 ? { status: "not-found" } : { status: "closed" };
  }
  const rows = await client.$queryRaw<{ started: boolean; open: boolean }[]>`
    UPDATE "BookingWindow"
    SET "closedAt" = NULL, "updatedAt" = now()
    WHERE "id" = 1
    RETURNING "opensAt" <= now() AS "started",
      "opensAt" <= now() AND now() < "closesAt" AS "open"`;
  const [row] = rows;
  if (!row) {
    return { status: "not-found" };
  }
  if (!row.started) {
    return { status: "reopened", booking: "not-open" };
  }
  return { status: "reopened", booking: row.open ? "open" : "closed" };
}
