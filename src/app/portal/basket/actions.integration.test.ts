// The basket confirmation action, called directly as anyone on the internet
// could. Only the headers of the request being served are faked: sessions and
// cookies are real. The engine under the action is tested in
// src/lib/reservations/; this file is about the endpoint.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/basket/actions";
import { db } from "@/lib/core/db";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../../tests/support/auth-requests";
import { createVariant } from "../../../../tests/support/costume-records";
import { emptyDatabase } from "../../../../tests/support/empty-database";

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
  return user;
}

async function openWindow() {
  const now = Date.now();
  await db.bookingWindow.create({
    data: {
      opensAt: new Date(now - 60_000),
      closesAt: new Date(now + 60_000),
    },
  });
}

async function openBasket() {
  await openWindow();
  return createVariant(db, { totalQty: 5 });
}

function basketInput(variantId: string, quantity = 2) {
  return {
    teamName: "Poussines — pirates",
    submissionId: randomUUID(),
    lines: [{ variantId, quantity }],
  };
}

const stateOf = async (variantId: string) => ({
  reservations: await db.reservation.count(),
  availableQty: (
    await db.variant.findUniqueOrThrow({ where: { id: variantId } })
  ).availableQty,
});

describe("who may confirm a basket", () => {
  test("the module exports the basket actions", () => {
    expect(Object.keys(actions).sort()).toEqual([
      "confirmBasket",
      "readBasketAvailability",
    ]);
  });

  test("a visitor is refused, and nothing changes", async () => {
    const { id } = await openBasket();
    const input = basketInput(id);
    const before = await stateOf(id);

    expect(await actions.confirmBasket(input)).toEqual({
      status: "signed-out",
    });
    expect(await stateOf(id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a deactivated coach is refused, and nothing changes", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { id } = await openBasket();
    const input = basketInput(id);
    await db.user.update({
      where: { id: coachId },
      data: { deactivatedAt: new Date() },
    });
    const before = await stateOf(id);

    expect(await actions.confirmBasket(input)).toEqual({
      status: "signed-out",
    });
    expect(await stateOf(id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a coach books", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { id } = await openBasket();

    const result = await actions.confirmBasket(basketInput(id));

    expect(result).toEqual({
      status: "booked",
      reservationId: expect.any(String),
      lines: [{ status: "booked", variantId: id, label: "S", quantity: 2 }],
    });
    expect(await stateOf(id)).toEqual({ reservations: 1, availableQty: 3 });
    const reservation = await db.reservation.findFirstOrThrow();
    expect(reservation).toMatchObject({
      coachId,
      teamName: "Poussines — pirates",
      status: "RESERVED",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("an admin books too", async () => {
    const { id: adminId } = await signedIn("ADMIN");
    const { id } = await openBasket();

    const result = await actions.confirmBasket(basketInput(id));

    expect(result.status).toBe("booked");
    const reservation = await db.reservation.findFirstOrThrow();
    expect(reservation.coachId).toBe(adminId);
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("the reservation belongs to the signed-in account", () => {
  test("a coach id in the input is ignored", async () => {
    const { id: coachId } = await signedIn("COACH");
    const someoneElse = await createAccount({ role: "COACH" });
    const { id } = await openBasket();

    const result = await actions.confirmBasket({
      ...basketInput(id),
      coachId: someoneElse.id,
    });

    expect(result.status).toBe("booked");
    const reservation = await db.reservation.findFirstOrThrow();
    expect(reservation.coachId).toBe(coachId);
    expect(reservation.coachId).not.toBe(someoneElse.id);
  });
});

describe("invalid input", () => {
  test("is refused with the field to correct, or without a word about it", async () => {
    await signedIn("COACH");
    const { id } = await openBasket();
    const input = basketInput(id);

    expect(await actions.confirmBasket("text")).toEqual({ status: "invalid" });
    expect(await actions.confirmBasket({ ...input, teamName: " " })).toEqual({
      status: "invalid-fields",
      errors: { teamName: "Saisissez l’équipe ou le spectacle." },
    });
    expect(
      await actions.confirmBasket({ ...input, submissionId: "again" }),
    ).toEqual({ status: "invalid" });
    expect(await actions.confirmBasket({ ...input, lines: [] })).toEqual({
      status: "invalid-fields",
      errors: { basket: "Le panier est vide." },
    });
    expect(
      await actions.confirmBasket({
        ...input,
        lines: [
          { variantId: id, quantity: 1 },
          { variantId: id, quantity: 1 },
        ],
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: { basket: "Chaque taille ne peut apparaître qu’une fois." },
    });
    expect(
      await actions.confirmBasket({
        ...input,
        lines: [{ variantId: id, quantity: 0 }],
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: { lines: ["La quantité doit être supérieure à 0."] },
    });

    expect(await stateOf(id)).toEqual({ reservations: 0, availableQty: 5 });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("the booking window", () => {
  test.each([
    ["a coach", () => signedIn("COACH")],
    ["an admin", () => signedIn("ADMIN")],
  ])("%s books nothing outside the window", async (_who, become) => {
    await become();
    const now = Date.now();
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(now + 60_000),
        closesAt: new Date(now + 120_000),
      },
    });
    const { id } = await createVariant(db, { totalQty: 5 });
    const before = await stateOf(id);

    const result = await actions.confirmBasket(basketInput(id));

    expect(result).toEqual({
      status: "window-closed",
      window: expect.objectContaining({ state: "not-open" }),
    });
    expect(await stateOf(id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("what the answer says", () => {
  test("a short line is not booked, and the coach learns what is left", async () => {
    await signedIn("COACH");
    await openWindow();
    const { id } = await createVariant(db, { totalQty: 5, availableQty: 2 });

    const result = await actions.confirmBasket(basketInput(id, 3));

    expect(result).toEqual({
      status: "nothing-booked",
      lines: [
        {
          status: "short",
          variantId: id,
          label: "S",
          requested: 3,
          available: 2,
        },
      ],
    });
    expect(await stateOf(id)).toEqual({ reservations: 0, availableQty: 2 });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a repeated submission id returns the same answer", async () => {
    await signedIn("COACH");
    const { id } = await openBasket();
    const input = basketInput(id);

    const first = await actions.confirmBasket(input);
    const repeat = await actions.confirmBasket(input);

    expect(first.status).toBe("booked");
    if (first.status !== "booked") {
      throw new Error("the first confirmation did not book");
    }
    expect(repeat).toMatchObject({
      status: "already-booked",
      reservationId: first.reservationId,
      lines: first.lines,
    });
    expect(await stateOf(id)).toEqual({ reservations: 1, availableQty: 3 });
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

describe("failures", () => {
  test("a database failure is answered without saying what it was", async () => {
    await signedIn("COACH");
    const { id } = await openBasket();
    vi.spyOn(db, "$transaction").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(await actions.confirmBasket(basketInput(id))).toEqual({
      status: "failed",
    });
    expect(await db.reservation.count()).toBe(0);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("reading the stock of the basket's lines", () => {
  test("a visitor gets nothing, and no stock is read", async () => {
    const { id } = await openBasket();
    const read = vi.spyOn(db.variant, "findMany");

    expect(await actions.readBasketAvailability({ variantIds: [id] })).toEqual({
      status: "signed-out",
    });
    expect(read).not.toHaveBeenCalled();
  });

  test("a deactivated coach gets nothing", async () => {
    const { id: coachId } = await signedIn("COACH");
    const { id } = await openBasket();
    await db.user.update({
      where: { id: coachId },
      data: { deactivatedAt: new Date() },
    });

    expect(await actions.readBasketAvailability({ variantIds: [id] })).toEqual({
      status: "signed-out",
    });
  });

  test("a broken request is refused", async () => {
    await signedIn("COACH");

    expect(await actions.readBasketAvailability("text")).toEqual({
      status: "invalid",
    });
    expect(
      await actions.readBasketAvailability({ variantIds: ["not-a-uuid"] }),
    ).toEqual({ status: "invalid" });
    expect(
      await actions.readBasketAvailability({
        variantIds: Array.from({ length: 101 }, () => randomUUID()),
      }),
    ).toEqual({ status: "invalid" });
  });

  test("a coach reads the stock, the labels and what cannot be booked", async () => {
    await signedIn("COACH");
    const model = await db.costumeModel.create({
      data: { name: "Tutus d’été", category: "BOTTOM" },
    });
    const available = await createVariant(db, {
      costumeModelId: model.id,
      label: "7 ans",
      totalQty: 5,
      availableQty: 3,
    });
    const soldOut = await createVariant(db, {
      costumeModelId: model.id,
      label: "8 ans",
      totalQty: 2,
      availableQty: 0,
    });
    const archivedVariant = await createVariant(db, {
      costumeModelId: model.id,
      label: "9 ans",
      totalQty: 2,
      availableQty: 2,
    });
    await db.variant.update({
      where: { id: archivedVariant.id },
      data: { archivedAt: new Date() },
    });
    const archivedModel = await db.costumeModel.create({
      data: {
        name: "Costume archivé",
        category: "TOP",
        archivedAt: new Date(),
      },
    });
    const inArchivedModel = await createVariant(db, {
      costumeModelId: archivedModel.id,
      label: "M",
      totalQty: 4,
      availableQty: 4,
    });
    const unknown = randomUUID();

    const result = await actions.readBasketAvailability({
      variantIds: [
        soldOut.id,
        available.id,
        archivedVariant.id,
        inArchivedModel.id,
        unknown,
      ],
    });

    expect(result).toEqual({
      status: "available",
      lines: [
        {
          variantId: soldOut.id,
          bookable: true,
          availableQty: 0,
          costumeModelName: "Tutus d’été",
          label: "8 ans",
        },
        {
          variantId: available.id,
          bookable: true,
          availableQty: 3,
          costumeModelName: "Tutus d’été",
          label: "7 ans",
        },
        {
          variantId: archivedVariant.id,
          bookable: false,
          availableQty: 2,
          costumeModelName: "Tutus d’été",
          label: "9 ans",
        },
        {
          variantId: inArchivedModel.id,
          bookable: false,
          availableQty: 4,
          costumeModelName: "Costume archivé",
          label: "M",
        },
        {
          variantId: unknown,
          bookable: false,
          availableQty: 0,
          costumeModelName: null,
          label: null,
        },
      ],
    });
  });

  test("an empty basket reads no stock", async () => {
    await signedIn("COACH");
    const read = vi.spyOn(db.variant, "findMany");

    expect(await actions.readBasketAvailability({ variantIds: [] })).toEqual({
      status: "available",
      lines: [],
    });
    expect(read).not.toHaveBeenCalled();
  });

  test("a database failure is answered without saying what it was", async () => {
    await signedIn("COACH");
    const { id } = await openBasket();
    vi.spyOn(db.variant, "findMany").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(await actions.readBasketAvailability({ variantIds: [id] })).toEqual({
      status: "failed",
    });
  });
});
