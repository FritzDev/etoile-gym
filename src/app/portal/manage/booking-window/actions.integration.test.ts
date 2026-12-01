// The booking window actions, called directly as anyone on the internet could.
// Only the headers of the request being served are faked: sessions and cookies
// are real.
import { AsyncLocalStorage } from "node:async_hooks";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/manage/booking-window/actions";
import { db } from "@/lib/core/db";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../../../tests/support/empty-database";

const incoming = vi.hoisted(() => ({ cookie: "" }));
const perRequest = new AsyncLocalStorage<string>();
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: perRequest.getStore() ?? incoming.cookie }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

beforeEach(async () => {
  incoming.cookie = "";
  vi.mocked(refresh).mockClear();
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

let address = 0;
function nextAddress() {
  address += 1;
  return `198.21.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signInAs(email: string, password: string) {
  const response = await sendSignIn(email, password, { ip: nextAddress() });
  return { status: response.status, cookie: cookieOf(response) };
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const { cookie } = await signInAs(user.email, user.password);
  incoming.cookie = cookie;
  return { ...user, cookie };
}

const windowState = () => db.bookingWindow.findMany({ orderBy: { id: "asc" } });

function createWindow() {
  return db.bookingWindow.create({
    data: {
      opensAt: new Date("2027-01-10T07:00:00.000Z"),
      closesAt: new Date("2027-01-20T17:00:00.000Z"),
    },
  });
}

const input = {
  opensAt: "2027-01-10T08:00",
  closesAt: "2027-01-20T18:00",
};

const requests: Record<
  keyof typeof actions,
  () => Promise<{ status: string }>
> = {
  saveBookingWindow: () => actions.saveBookingWindow(input),
  closeBooking: () => actions.closeBooking(),
  reopenBooking: () => actions.reopenBooking(),
};

describe("who may call the booking window actions", () => {
  const callers: [string, string, () => Promise<unknown>][] = [
    ["a visitor", "signed-out", async () => {}],
    ["a coach", "forbidden", () => signedIn("COACH")],
    [
      "a deactivated admin",
      "signed-out",
      async () => {
        const { id } = await signedIn("ADMIN");
        await db.user.update({
          where: { id },
          data: { deactivatedAt: new Date() },
        });
      },
    ],
    [
      "a demoted admin",
      "forbidden",
      async () => {
        const { id } = await signedIn("ADMIN");
        await db.user.update({ where: { id }, data: { role: "COACH" } });
      },
    ],
  ];

  test("the list below names every action", () => {
    expect(Object.keys(requests).sort()).toEqual(Object.keys(actions).sort());
  });

  describe.each(callers)("%s", (_caller, refusal, become) => {
    test("is refused every action, and nothing changes", async () => {
      await createAccount({ role: "ADMIN" });
      await createWindow();
      await become();

      for (const [name, send] of Object.entries(requests)) {
        const before = await windowState();

        const result = await send();

        expect(result, name).toEqual({ status: refusal });
        expect(await windowState(), name).toEqual(before);
        expect(refresh, name).not.toHaveBeenCalled();
      }
    }, 30_000);
  });
});

describe("saving the dates", () => {
  test("reads the typed Paris times as UTC", async () => {
    await signedIn("ADMIN");

    expect(await actions.saveBookingWindow(input)).toEqual({
      status: "saved",
      manuallyClosed: false,
    });

    expect(await windowState()).toMatchObject([
      {
        id: 1,
        opensAt: new Date("2027-01-10T07:00:00.000Z"),
        closesAt: new Date("2027-01-20T17:00:00.000Z"),
        closedAt: null,
      },
    ]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("refuses a closing that is not after the opening", async () => {
    await signedIn("ADMIN");

    expect(
      await actions.saveBookingWindow({
        opensAt: "2027-01-10T08:00",
        closesAt: "2027-01-10T08:00",
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: { closesAt: "La fermeture doit être après l’ouverture." },
    });
    expect(await windowState()).toEqual([]);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("names each field the form must correct", async () => {
    await signedIn("ADMIN");

    expect(await actions.saveBookingWindow({})).toEqual({
      status: "invalid-fields",
      errors: {
        opensAt: "Saisissez la date et l’heure d’ouverture.",
        closesAt: "Saisissez la date et l’heure de fermeture.",
      },
    });
    expect(
      await actions.saveBookingWindow({
        opensAt: "2026-03-29T02:30",
        closesAt: "2026-03-29T10:00",
      }),
    ).toMatchObject({
      status: "invalid-fields",
      errors: { opensAt: expect.stringContaining("n’existent pas à Paris") },
    });
  });

  test("answers a request it cannot place with a generic refusal", async () => {
    await signedIn("ADMIN");

    expect(await actions.saveBookingWindow("text")).toEqual({
      status: "invalid",
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("keeps the one window", async () => {
    await signedIn("ADMIN");
    await createWindow();

    expect(
      await actions.saveBookingWindow({
        opensAt: "2027-02-01T09:00",
        closesAt: "2027-02-10T19:00",
      }),
    ).toEqual({ status: "saved", manuallyClosed: false });
    expect(await windowState()).toMatchObject([
      {
        id: 1,
        opensAt: new Date("2027-02-01T08:00:00.000Z"),
        closesAt: new Date("2027-02-10T18:00:00.000Z"),
      },
    ]);
  });

  test("keeps the stored instant of a field the admin did not touch", async () => {
    await signedIn("ADMIN");
    // 31 October 2027 is the last Sunday of October: 02:30 exists twice, and
    // this opening is the second occurrence.
    await db.bookingWindow.create({
      data: {
        opensAt: new Date("2027-10-31T01:30:00.000Z"),
        closesAt: new Date("2027-10-31T03:00:00.000Z"),
      },
    });

    expect(
      await actions.saveBookingWindow({
        opensAt: "2027-10-31T02:30",
        closesAt: "2027-10-31T05:00",
      }),
    ).toEqual({ status: "saved", manuallyClosed: false });

    expect(await windowState()).toMatchObject([
      {
        opensAt: new Date("2027-10-31T01:30:00.000Z"),
        closesAt: new Date("2027-10-31T04:00:00.000Z"),
      },
    ]);
  });

  test("keeps the seconds of a field the admin did not touch", async () => {
    await signedIn("ADMIN");
    await db.bookingWindow.create({
      data: {
        opensAt: new Date("2027-01-10T07:00:00.000Z"),
        closesAt: new Date("2027-01-20T17:00:45.250Z"),
      },
    });

    expect(
      await actions.saveBookingWindow({
        opensAt: "2027-01-10T09:00",
        closesAt: "2027-01-20T18:00",
      }),
    ).toEqual({ status: "saved", manuallyClosed: false });

    expect(await windowState()).toMatchObject([
      {
        opensAt: new Date("2027-01-10T08:00:00.000Z"),
        closesAt: new Date("2027-01-20T17:00:45.250Z"),
      },
    ]);
  });

  test("says when a manual close still applies", async () => {
    await signedIn("ADMIN");
    await db.bookingWindow.create({
      data: {
        opensAt: new Date("2027-01-10T07:00:00.000Z"),
        closesAt: new Date("2027-01-20T17:00:00.000Z"),
        closedAt: new Date("2027-01-05T09:00:00.000Z"),
      },
    });

    expect(await actions.saveBookingWindow(input)).toEqual({
      status: "saved",
      manuallyClosed: true,
    });
  });

  test("answers a database failure without saying what it was", async () => {
    await signedIn("ADMIN");
    vi.spyOn(db, "$executeRaw").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(await actions.saveBookingWindow(input)).toEqual({
      status: "failed",
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("closing and reopening", () => {
  test("close at once, then reopen at once", async () => {
    await signedIn("ADMIN");
    await createWindow();

    expect(await actions.closeBooking()).toEqual({ status: "closed" });
    expect((await windowState())[0]?.closedAt).not.toBeNull();
    expect(refresh).toHaveBeenCalledOnce();

    expect(await actions.reopenBooking()).toEqual({
      status: "reopened",
      // These dates are still in the future.
      booking: "not-open",
    });
    expect((await windowState())[0]?.closedAt).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  test("says where reopening leaves booking", async () => {
    await signedIn("ADMIN");
    const now = Date.now();
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(now - 60_000),
        closesAt: new Date(now + 60_000),
      },
    });

    expect(await actions.closeBooking()).toEqual({ status: "closed" });
    expect(await actions.reopenBooking()).toEqual({
      status: "reopened",
      booking: "open",
    });
  });

  test("warns only when the closing date has passed", async () => {
    await signedIn("ADMIN");
    const now = Date.now();
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(now - 120_000),
        closesAt: new Date(now - 60_000),
      },
    });

    expect(await actions.closeBooking()).toEqual({ status: "closed" });
    expect(await actions.reopenBooking()).toEqual({
      status: "reopened",
      booking: "closed",
    });
  });

  test("needs a window first", async () => {
    await signedIn("ADMIN");

    expect(await actions.closeBooking()).toEqual({ status: "not-found" });
    expect(await actions.reopenBooking()).toEqual({ status: "not-found" });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  test("answers a database failure without saying what it was", async () => {
    await signedIn("ADMIN");
    await createWindow();
    vi.spyOn(db, "$executeRaw").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(await actions.closeBooking()).toEqual({ status: "failed" });
    expect(refresh).not.toHaveBeenCalled();
  });
});
