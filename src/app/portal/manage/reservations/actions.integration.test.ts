// The admin reservation actions, called directly as anyone on the internet
// could. Only the headers of the request being served are faked: sessions and
// cookies are real. The engine under the actions is tested in
// src/lib/reservations/; this file is about the endpoints, and proves a coach
// cannot call any of them.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/manage/reservations/actions";
import { db } from "@/lib/core/db";
import { changeMyReservationLine } from "@/lib/reservations/my-reservations";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../../../tests/support/auth-requests";
import {
  createReservation,
  createVariant,
} from "../../../../../tests/support/costume-records";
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
  return `198.22.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signInAs(email: string, password: string) {
  const response = await sendSignIn(email, password, { ip: nextAddress() });
  return { status: response.status, cookie: cookieOf(response) };
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const { cookie } = await signInAs(user.email, user.password);
  incoming.cookie = cookie;
  return user;
}

// A reservation holding stock, as a confirmation leaves it.
async function reservationOfCoach(coachId: string) {
  const variant = await createVariant(db, { sizeValue: "7", totalQty: 5 });
  const reservation = await createReservation(db, coachId, {
    teamName: "Poussines — pirates",
    lines: [{ variantId: variant.id, quantity: 2 }],
  });
  const lines = await db.reservationLine.findMany({
    where: { reservationId: reservation.id },
  });
  return { variant, reservation, lines };
}

// What the handout screen sends: the version its read of the reservation
// showed.
const versionOf = async (reservationId: string) =>
  (
    await db.reservation.findUniqueOrThrow({
      where: { id: reservationId },
    })
  ).updatedAt.toISOString();

const stateOf = async (variantId: string, reservationId: string) => ({
  availableQty: (
    await db.variant.findUniqueOrThrow({ where: { id: variantId } })
  ).availableQty,
  reservation: await db.reservation.findUniqueOrThrow({
    where: { id: reservationId },
  }),
});

// What the return form sends for a reservation: everything came back.
const returnAnswerOf = (
  reservationId: string,
  lines: { id: string; quantity: number }[],
) => ({
  reservationId,
  lines: lines.map(({ id, quantity }) => ({
    lineId: id,
    returnedQty: quantity,
  })),
});

describe("who may call the admin reservation actions", () => {
  const requestsFor = (
    reservationId: string,
    lines: { id: string; quantity: number }[],
  ) => ({
    checkOutReservation: () => actions.checkOutReservation({ reservationId }),
    cancelReservation: () => actions.cancelReservation({ reservationId }),
    recordReturn: () =>
      actions.recordReturn(returnAnswerOf(reservationId, lines)),
  });

  test("the list below names every action", () => {
    expect(Object.keys(actions).sort()).toEqual([
      "cancelReservation",
      "checkOutReservation",
      "recordReturn",
    ]);
    expect(Object.keys(requestsFor(randomUUID(), [])).sort()).toEqual(
      Object.keys(actions).sort(),
    );
  });

  const callers: [string, string, () => Promise<unknown>][] = [
    ["a visitor", "signed-out", async () => {}],
    [
      "a coach",
      "forbidden",
      async () => {
        await signedIn("COACH");
      },
    ],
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

  describe.each(callers)("%s", (_caller, refusal, become) => {
    test("is refused every action, and nothing changes", async () => {
      const coach = await db.user.create({
        data: {
          name: "Aline Martin",
          email: `coach-${randomUUID()}@example.com`,
        },
      });
      const { variant, reservation, lines } = await reservationOfCoach(
        coach.id,
      );
      await become();
      const before = await stateOf(variant.id, reservation.id);

      for (const [name, send] of Object.entries(
        requestsFor(reservation.id, lines),
      )) {
        const result = await send();

        expect(result, name).toEqual({ status: refusal });
        expect(await stateOf(variant.id, reservation.id), name).toEqual(before);
        expect(refresh, name).not.toHaveBeenCalled();
      }
    }, 30_000);
  });
});

describe("an admin acts on a reservation", () => {
  test("checks it out, recording the date and the admin", async () => {
    const { id: adminId } = await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { variant, reservation } = await reservationOfCoach(coach.id);

    const result = await actions.checkOutReservation({
      reservationId: reservation.id,
      version: await versionOf(reservation.id),
    });

    expect(result).toEqual({ status: "checked-out" });
    const row = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(row.status).toBe("CHECKED_OUT");
    expect(row.checkedOutAt).toEqual(expect.any(Date));
    expect(row.checkedOutById).toBe(adminId);
    expect(
      (
        await db.variant.findUniqueOrThrow({
          where: { id: variant.id },
        })
      ).availableQty,
    ).toBe(3);
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("cancels it and puts its stock back", async () => {
    await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { variant, reservation } = await reservationOfCoach(coach.id);

    const result = await actions.cancelReservation({
      reservationId: reservation.id,
    });

    expect(result).toEqual({ status: "cancelled" });
    expect((await stateOf(variant.id, reservation.id)).availableQty).toBe(5);
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("records a return: the reservation closes, every answer is kept and the stock settles once", async () => {
    const { id: adminId } = await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { variant, reservation, lines } = await reservationOfCoach(coach.id);
    await actions.checkOutReservation({
      reservationId: reservation.id,
      version: await versionOf(reservation.id),
    });
    vi.mocked(refresh).mockClear();

    // One of the two pieces did not come back.
    const result = await actions.recordReturn({
      reservationId: reservation.id,
      lines: lines.map(({ id, quantity }) => ({
        lineId: id,
        returnedQty: quantity - 1,
      })),
    });

    expect(result).toEqual({ status: "returned" });
    const row = await db.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });
    expect(row.status).toBe("RETURNED");
    expect(row.returnedAt).toEqual(expect.any(Date));
    expect(row.returnedById).toBe(adminId);
    const line = await db.reservationLine.findUniqueOrThrow({
      where: { id: lines[0]?.id ?? "" },
    });
    expect(line.returnedQty).toBe(1);
    // The missing piece left the stock; the returned one is available again.
    expect(
      await db.variant.findUniqueOrThrow({ where: { id: variant.id } }),
    ).toMatchObject({ availableQty: 4, totalQty: 4 });
    expect(refresh).toHaveBeenCalledOnce();
  }, 30_000);

  test("refuses a return of a reservation that is not out, and re-reads it", async () => {
    await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { variant, reservation, lines } = await reservationOfCoach(coach.id);
    const before = await stateOf(variant.id, reservation.id);

    expect(
      await actions.recordReturn(returnAnswerOf(reservation.id, lines)),
    ).toEqual({ status: "not-checked-out" });
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(refresh).toHaveBeenCalledOnce();
  }, 30_000);

  test("refuses a return whose lines do not match the reservation, and re-reads it", async () => {
    await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { variant, reservation } = await reservationOfCoach(coach.id);
    await actions.checkOutReservation({
      reservationId: reservation.id,
      version: await versionOf(reservation.id),
    });
    vi.mocked(refresh).mockClear();
    const before = await stateOf(variant.id, reservation.id);

    expect(
      await actions.recordReturn({
        reservationId: reservation.id,
        lines: [{ lineId: randomUUID(), returnedQty: 1 }],
      }),
    ).toEqual({ status: "invalid-lines" });
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(refresh).toHaveBeenCalledOnce();
  }, 30_000);

  test("refuses a second return of the same reservation, and re-reads it", async () => {
    await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { variant, reservation, lines } = await reservationOfCoach(coach.id);
    await actions.checkOutReservation({
      reservationId: reservation.id,
      version: await versionOf(reservation.id),
    });
    await actions.recordReturn(returnAnswerOf(reservation.id, lines));
    vi.mocked(refresh).mockClear();
    const before = await stateOf(variant.id, reservation.id);

    expect(
      await actions.recordReturn(returnAnswerOf(reservation.id, lines)),
    ).toEqual({ status: "not-checked-out" });
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(refresh).toHaveBeenCalledOnce();
  }, 30_000);

  test("refuses a reservation another admin changed meanwhile, and re-reads it", async () => {
    await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { variant, reservation } = await reservationOfCoach(coach.id);
    // The version the admin's page showed, read before another admin checked
    // the reservation out: the status names the refusal.
    const version = await versionOf(reservation.id);
    await actions.checkOutReservation({
      reservationId: reservation.id,
      version,
    });
    vi.mocked(refresh).mockClear();
    const before = await stateOf(variant.id, reservation.id);

    expect(
      await actions.checkOutReservation({
        reservationId: reservation.id,
        version,
      }),
    ).toEqual({ status: "not-reserved" });
    expect(
      await actions.cancelReservation({ reservationId: reservation.id }),
    ).toEqual({ status: "not-reserved" });
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    // The refusal is caused by another admin's change: the page must re-read
    // it instead of keeping the stale handout on screen.
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  test("refuses a stale checkout: a coach changed a line after the page was read", async () => {
    await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { variant, reservation, lines } = await reservationOfCoach(coach.id);
    const version = await versionOf(reservation.id);
    const line = lines[0];
    if (!line) {
      throw new Error("the reservation needs its line");
    }

    // The coach lowers the line's quantity after the admin's page was read,
    // as their own screen does: the reservation stays RESERVED.
    await db.$transaction((tx) =>
      changeMyReservationLine(tx, {
        coachId: coach.id,
        reservationId: reservation.id,
        lineId: line.id,
        quantity: 1,
      }),
    );
    const before = await stateOf(variant.id, reservation.id);

    expect(
      await actions.checkOutReservation({
        reservationId: reservation.id,
        version,
      }),
    ).toEqual({ status: "stale" });
    // Nothing was checked out, and the refusal re-read the page.
    expect(await stateOf(variant.id, reservation.id)).toEqual(before);
    expect(refresh).toHaveBeenCalledOnce();
  }, 30_000);

  test("answers an unknown reservation with not found, and re-reads it", async () => {
    await signedIn("ADMIN");

    expect(
      await actions.checkOutReservation({
        reservationId: randomUUID(),
        version: new Date().toISOString(),
      }),
    ).toEqual({ status: "not-found" });
    expect(
      await actions.cancelReservation({ reservationId: randomUUID() }),
    ).toEqual({ status: "not-found" });
    expect(
      await actions.recordReturn({
        reservationId: randomUUID(),
        lines: [{ lineId: randomUUID(), returnedQty: 1 }],
      }),
    ).toEqual({ status: "not-found" });
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  test("treats a crafted request as invalid, without a word about it", async () => {
    await signedIn("ADMIN");

    expect(await actions.checkOutReservation("text")).toEqual({
      status: "invalid",
    });
    expect(
      await actions.checkOutReservation({
        reservationId: randomUUID(),
      }),
    ).toEqual({ status: "invalid" });
    expect(
      await actions.checkOutReservation({
        reservationId: randomUUID(),
        version: "today",
      }),
    ).toEqual({ status: "invalid" });
    expect(await actions.cancelReservation({ reservationId: "no" })).toEqual({
      status: "invalid",
    });
    expect(
      await actions.recordReturn({
        reservationId: randomUUID(),
        lines: [],
      }),
    ).toEqual({ status: "invalid" });
    expect(
      await actions.recordReturn({
        reservationId: randomUUID(),
        lines: [{ lineId: "no", returnedQty: 1 }],
      }),
    ).toEqual({ status: "invalid" });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("answers a database failure without saying what it was", async () => {
    await signedIn("ADMIN");
    const coach = await db.user.create({
      data: {
        name: "Aline Martin",
        email: `coach-${randomUUID()}@example.com`,
      },
    });
    const { reservation, lines } = await reservationOfCoach(coach.id);
    vi.spyOn(db, "$transaction")
      .mockRejectedValueOnce(new Error("connection lost"))
      .mockRejectedValueOnce(new Error("connection lost"));

    expect(
      await actions.checkOutReservation({
        reservationId: reservation.id,
        version: await versionOf(reservation.id),
      }),
    ).toEqual({ status: "failed" });
    expect(
      await actions.recordReturn(returnAnswerOf(reservation.id, lines)),
    ).toEqual({ status: "failed" });
    expect(refresh).not.toHaveBeenCalled();
  });
});
