// The booking window on a real PostgreSQL: the decision, its exact
// boundaries, saving, closing by hand, and the lock an admin waits for.
import { beforeEach, describe, expect, test } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import {
  bookingWindowStatus,
  saveBookingWindow,
  setBookingClosed,
} from "@/lib/booking/booking-window";
import { db } from "@/lib/core/db";
import { emptyDatabase } from "../../../tests/support/empty-database";

beforeEach(() => emptyDatabase(db));

const opensAt = new Date("2027-01-10T08:00:00.000Z");
const closesAt = new Date("2027-01-20T18:00:00.000Z");

function createWindow(
  client: Prisma.TransactionClient | typeof db,
  values: { opensAt?: Date; closesAt?: Date; closedAt?: Date | null } = {},
) {
  return client.bookingWindow.create({
    data: {
      opensAt: values.opensAt ?? opensAt,
      closesAt: values.closesAt ?? closesAt,
      closedAt: values.closedAt ?? null,
    },
  });
}

const plus = (date: Date, milliseconds: number) =>
  new Date(date.getTime() + milliseconds);

// now() is fixed inside a transaction: the boundaries can be exact.
async function inTransaction<T>(
  work: (client: Prisma.TransactionClient) => Promise<T>,
) {
  return db.$transaction((client) => work(client));
}

async function databaseNow(client: Prisma.TransactionClient) {
  const [row] = await client.$queryRaw<{ now: Date }[]>`SELECT now()`;
  if (!row) {
    throw new Error("the database has no clock");
  }
  return row.now;
}

describe("the decision", () => {
  test("says when nothing has been set", async () => {
    expect(await bookingWindowStatus(db)).toEqual({
      state: "not-configured",
      window: null,
    });
  });

  test.each([
    ["one millisecond before opening", 1, 60_000, "not-open"],
    ["at the opening instant", 0, 60_000, "open"],
    ["inside the period", -60_000, 60_000, "open"],
    ["one millisecond before closing", -60_000, 1, "open"],
    ["at the closing instant", -60_000, 0, "closed"],
    ["after closing", -60_000, -1, "closed"],
  ])("%s: %s", async (_name, opensOffset, closesOffset, expected) => {
    await inTransaction(async (tx) => {
      const now = await databaseNow(tx);
      await createWindow(tx, {
        opensAt: plus(now, opensOffset),
        closesAt: plus(now, closesOffset),
      });

      const status = await bookingWindowStatus(tx);
      expect(status.state).toBe(expected);
    });
  });

  test("a manual close wins over the dates", async () => {
    await inTransaction(async (tx) => {
      const now = await databaseNow(tx);
      await createWindow(tx, {
        opensAt: plus(now, -60_000),
        closesAt: plus(now, 60_000),
        closedAt: now,
      });

      const status = await bookingWindowStatus(tx);
      expect(status).toEqual({
        state: "closed",
        window: {
          opensAt: plus(now, -60_000),
          closesAt: plus(now, 60_000),
          closedAt: now,
        },
      });
    });
  });

  test("gives the dates it decided with", async () => {
    await createWindow(db);

    expect(await bookingWindowStatus(db)).toEqual({
      state: "not-open",
      window: { opensAt, closesAt, closedAt: null },
    });
  });
});

describe("saving the dates", () => {
  test("creates the one window", async () => {
    expect(await saveBookingWindow(db, { opensAt, closesAt })).toEqual({
      status: "saved",
    });

    expect(await db.bookingWindow.findMany()).toMatchObject([
      { id: 1, opensAt, closesAt, closedAt: null },
    ]);
  });

  test("updates it without lifting a manual close", async () => {
    await createWindow(db, { closedAt: new Date("2027-01-05T09:00:00.000Z") });
    const later = plus(closesAt, 86_400_000);

    expect(await saveBookingWindow(db, { opensAt, closesAt: later })).toEqual({
      status: "saved",
    });

    const window = await db.bookingWindow.findUniqueOrThrow({
      where: { id: 1 },
    });
    expect(window.closesAt).toEqual(later);
    expect(window.closedAt).not.toBeNull();
    expect(await db.bookingWindow.count()).toBe(1);
  });

  test("refuses a closing that is not after the opening", async () => {
    for (const invalid of [opensAt, plus(opensAt, -1)]) {
      expect(
        await saveBookingWindow(db, { opensAt, closesAt: invalid }),
      ).toEqual({ status: "period-invalid" });
    }
    expect(await db.bookingWindow.count()).toBe(0);
  });
});

describe("closing and reopening by hand", () => {
  test("needs a window first", async () => {
    expect(await setBookingClosed(db, { closed: true })).toEqual({
      status: "not-found",
    });
    expect(await setBookingClosed(db, { closed: false })).toEqual({
      status: "not-found",
    });
  });

  test("closes at once, then reopens", async () => {
    await createWindow(db);

    expect(await setBookingClosed(db, { closed: true })).toEqual({
      status: "closed",
    });
    expect(
      (await db.bookingWindow.findUniqueOrThrow({ where: { id: 1 } })).closedAt,
    ).not.toBeNull();
    expect((await bookingWindowStatus(db)).state).toBe("closed");

    expect(await setBookingClosed(db, { closed: false })).toEqual({
      status: "reopened",
      // These dates are still in the future: lifting the stop is not enough to
      // open booking, and nothing is wrong with them.
      booking: "not-open",
    });
    expect(
      (await db.bookingWindow.findUniqueOrThrow({ where: { id: 1 } })).closedAt,
    ).toBeNull();
  });

  test("keeps the first close time when clicked again", async () => {
    const first = new Date("2027-01-05T09:00:00.000Z");
    await createWindow(db, { closedAt: first });

    expect(await setBookingClosed(db, { closed: true })).toEqual({
      status: "closed",
    });
    expect(
      (await db.bookingWindow.findUniqueOrThrow({ where: { id: 1 } })).closedAt,
    ).toEqual(first);
  });

  test("says where the dates leave booking once lifted", async () => {
    await inTransaction(async (tx) => {
      const now = await databaseNow(tx);
      await createWindow(tx, {
        opensAt: plus(now, -60_000),
        closesAt: plus(now, 60_000),
        closedAt: now,
      });

      expect(await setBookingClosed(tx, { closed: false })).toEqual({
        status: "reopened",
        booking: "open",
      });
    });

    await emptyDatabase(db);
    await inTransaction(async (tx) => {
      const now = await databaseNow(tx);
      await createWindow(tx, {
        opensAt: plus(now, -120_000),
        closesAt: plus(now, -60_000),
        closedAt: now,
      });

      expect(await setBookingClosed(tx, { closed: false })).toEqual({
        status: "reopened",
        booking: "closed",
      });
    });
  });
});

// PostgreSQL reports a lock wait in pg_stat_activity: the change really is
// blocked, not only slower.
async function untilOneRequestWaits() {
  await expect
    .poll(async () => {
      const [row] = await db.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      return row?.waiting;
    })
    .toBe(1);
}

// PostgreSQL shows a lock in pg_locks: a SELECT ... FOR SHARE takes a ROW SHARE
// lock on the table itself, a plain SELECT only ACCESS SHARE.
async function locksOnTheWindow(client: Prisma.TransactionClient) {
  const [row] = await client.$queryRaw<{ shared: number }[]>`
    SELECT count(*)::int AS shared
    FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
    WHERE c.relname = 'BookingWindow'
      AND l.mode = 'RowShareLock'
      AND l.pid = pg_backend_pid()`;
  return row?.shared;
}

describe("the lock an admin waits for", () => {
  test("a confirmation read takes the lock", async () => {
    await createWindow(db);

    await inTransaction(async (tx) => {
      await bookingWindowStatus(tx, { lock: true });
      expect(await locksOnTheWindow(tx)).toBe(1);
    });
  });

  test("a screen that only shows the window takes no lock", async () => {
    await createWindow(db);

    await inTransaction(async (tx) => {
      await bookingWindowStatus(tx);
      expect(await locksOnTheWindow(tx)).toBe(0);
    });
  });

  test("saving waits for a transaction that read the window", async () => {
    await createWindow(db);
    const later = plus(closesAt, 86_400_000);
    const rollback = new Error("rollback");
    let saving: Promise<unknown> | undefined;

    await db
      .$transaction(
        async (tx) => {
          await bookingWindowStatus(tx, { lock: true });
          saving = saveBookingWindow(db, { opensAt, closesAt: later });
          await untilOneRequestWaits();
          throw rollback;
        },
        { timeout: 15_000 },
      )
      .catch((error) => {
        if (error !== rollback) {
          throw error;
        }
      });

    expect(await saving).toEqual({ status: "saved" });
    const window = await db.bookingWindow.findUniqueOrThrow({
      where: { id: 1 },
    });
    expect(window.closesAt).toEqual(later);
  });

  test("closing waits for a transaction that read the window", async () => {
    await createWindow(db);
    const rollback = new Error("rollback");
    let closing: Promise<unknown> | undefined;

    await db
      .$transaction(
        async (tx) => {
          await bookingWindowStatus(tx, { lock: true });
          closing = setBookingClosed(db, { closed: true });
          await untilOneRequestWaits();
          throw rollback;
        },
        { timeout: 15_000 },
      )
      .catch((error) => {
        if (error !== rollback) {
          throw error;
        }
      });

    expect(await closing).toEqual({ status: "closed" });
    expect(
      (await db.bookingWindow.findUniqueOrThrow({ where: { id: 1 } })).closedAt,
    ).not.toBeNull();
  });
});
