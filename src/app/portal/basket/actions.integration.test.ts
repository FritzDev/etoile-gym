// The basket confirmation action, called directly as anyone on the internet
// could. Only the headers of the request being served are faked: sessions and
// cookies are real. The engine under the action is tested in
// src/lib/reservations/; this file is about the endpoint.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/basket/actions";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { db } from "@/lib/core/db";
import {
  createTeam,
  createVariant,
} from "../../../../tests/support/article-records";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../../tests/support/auth-requests";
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
  // A coach books for their own team; a plain admin has none. A test links an
  // admin to a team when it needs one (docs/DECISIONS.md, 049).
  const team =
    role === "COACH"
      ? await createTeam(db, {
          name: `Équipe ${randomUUID()}`,
          coachIds: [user.id],
        })
      : null;
  return { ...user, teamId: team?.id };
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
  return createVariant(db, { sizeValue: "S", totalQty: 5 });
}

function basketInput(teamId: string, variantId: string, quantity = 2) {
  return {
    teamId,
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
    const input = basketInput(randomUUID(), id);
    const before = await stateOf(id);

    expect(await actions.confirmBasket(input)).toEqual({
      status: "signed-out",
    });
    expect(await stateOf(id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a deactivated coach is refused, and nothing changes", async () => {
    const coach = await signedIn("COACH");
    const { id } = await openBasket();
    const input = basketInput(coach.teamId as string, id);
    await db.user.update({
      where: { id: coach.id },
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
    const coach = await signedIn("COACH");
    const { id } = await openBasket();

    const result = await actions.confirmBasket(
      basketInput(coach.teamId as string, id),
    );

    expect(result).toEqual({
      status: "booked",
      reservationId: expect.any(String),
      lines: [{ status: "booked", variantId: id, label: "S", quantity: 2 }],
    });
    expect(await stateOf(id)).toEqual({ reservations: 1, availableQty: 3 });
    const reservation = await db.reservation.findFirstOrThrow();
    expect(reservation).toMatchObject({
      coachId: coach.id,
      teamId: coach.teamId,
      teamName: expect.any(String),
      status: "RESERVED",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("an admin linked to a team books for it", async () => {
    const admin = await signedIn("ADMIN");
    const team = await createTeam(db, {
      name: `Équipe ${randomUUID()}`,
      coachIds: [admin.id],
    });
    const { id } = await openBasket();

    const result = await actions.confirmBasket(basketInput(team.id, id));

    expect(result).toEqual({
      status: "booked",
      reservationId: expect.any(String),
      lines: [{ status: "booked", variantId: id, label: "S", quantity: 2 }],
    });
    expect(await stateOf(id)).toEqual({ reservations: 1, availableQty: 3 });
    const reservation = await db.reservation.findFirstOrThrow();
    expect(reservation).toMatchObject({
      coachId: admin.id,
      teamId: team.id,
      teamName: team.name,
      status: "RESERVED",
    });
  });

  test("an admin with no team books nothing", async () => {
    const admin = await signedIn("ADMIN");
    const { id } = await openBasket();
    const before = await stateOf(id);

    expect(await actions.confirmBasket(basketInput(randomUUID(), id))).toEqual({
      status: "team-unavailable",
    });
    expect(await stateOf(id)).toEqual(before);
    expect(await db.reservation.count({ where: { coachId: admin.id } })).toBe(
      0,
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("the reservation belongs to the signed-in account", () => {
  test("a coach id in the input is ignored", async () => {
    const coach = await signedIn("COACH");
    const someoneElse = await createAccount({ role: "COACH" });
    const { id } = await openBasket();

    const result = await actions.confirmBasket({
      ...basketInput(coach.teamId as string, id),
      coachId: someoneElse.id,
    });

    expect(result.status).toBe("booked");
    const reservation = await db.reservation.findFirstOrThrow();
    expect(reservation.coachId).toBe(coach.id);
    expect(reservation.coachId).not.toBe(someoneElse.id);
  });
});

describe("the team of the basket", () => {
  test("an unknown, inactive or foreign team books nothing", async () => {
    const coach = await signedIn("COACH");
    await openWindow();
    const { id } = await createVariant(db, { totalQty: 5 });
    const someoneElse = await createAccount({ role: "COACH" });
    const inactive = await createTeam(db, {
      name: `Inactive ${randomUUID()}`,
      coachIds: [coach.id],
    });
    await db.team.update({
      where: { id: inactive.id },
      data: { deactivatedAt: new Date() },
    });
    const foreign = await createTeam(db, {
      name: `Étrangère ${randomUUID()}`,
      coachIds: [someoneElse.id],
    });
    const before = await stateOf(id);

    for (const teamId of [randomUUID(), inactive.id, foreign.id]) {
      expect(await actions.confirmBasket(basketInput(teamId, id))).toEqual({
        status: "team-unavailable",
      });
    }

    expect(await stateOf(id)).toEqual(before);
    expect(refresh).not.toHaveBeenCalled();
  });

  test("an admin books nothing for an unknown, inactive or foreign team", async () => {
    const admin = await signedIn("ADMIN");
    await openWindow();
    const { id } = await createVariant(db, { totalQty: 5 });
    const other = await createAccount({ role: "COACH" });
    const inactive = await createTeam(db, {
      name: `Inactive ${randomUUID()}`,
      coachIds: [admin.id],
    });
    await db.team.update({
      where: { id: inactive.id },
      data: { deactivatedAt: new Date() },
    });
    const foreign = await createTeam(db, {
      name: `Étrangère ${randomUUID()}`,
      coachIds: [other.id],
    });
    const before = await stateOf(id);

    for (const teamId of [randomUUID(), inactive.id, foreign.id]) {
      expect(await actions.confirmBasket(basketInput(teamId, id))).toEqual({
        status: "team-unavailable",
      });
    }

    expect(await stateOf(id)).toEqual(before);
    expect(await db.reservation.count({ where: { coachId: admin.id } })).toBe(
      0,
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a repeated submission still answers after its team is deactivated", async () => {
    const coach = await signedIn("COACH");
    const { id } = await openBasket();
    const input = basketInput(coach.teamId as string, id);

    const first = await actions.confirmBasket(input);
    await db.team.update({
      where: { id: coach.teamId },
      data: { deactivatedAt: new Date() },
    });

    expect(await actions.confirmBasket(input)).toMatchObject({
      status: "already-booked",
      reservationId: first.status === "booked" ? first.reservationId : "",
    });
    expect(await stateOf(id)).toEqual({ reservations: 1, availableQty: 3 });
  });
});

describe("invalid input", () => {
  test("is refused with the field to correct, or without a word about it", async () => {
    const coach = await signedIn("COACH");
    const { id } = await openBasket();
    const input = basketInput(coach.teamId as string, id);

    expect(await actions.confirmBasket("text")).toEqual({ status: "invalid" });
    expect(await actions.confirmBasket({ ...input, teamId: " " })).toEqual({
      status: "invalid-fields",
      errors: { teamId: "Choisissez une équipe." },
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
  test("a coach books nothing outside the window", async () => {
    const coach = await signedIn("COACH");
    const now = Date.now();
    await db.bookingWindow.create({
      data: {
        opensAt: new Date(now + 60_000),
        closesAt: new Date(now + 120_000),
      },
    });
    const { id } = await createVariant(db, { totalQty: 5 });
    const before = await stateOf(id);

    const result = await actions.confirmBasket(
      basketInput(coach.teamId as string, id),
    );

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
    const coach = await signedIn("COACH");
    await openWindow();
    const { id } = await createVariant(db, {
      sizeValue: "S",
      totalQty: 5,
      availableQty: 2,
    });

    const result = await actions.confirmBasket(
      basketInput(coach.teamId as string, id, 3),
    );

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
    const coach = await signedIn("COACH");
    const { id } = await openBasket();
    const input = basketInput(coach.teamId as string, id);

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
    const coach = await signedIn("COACH");
    const { id } = await openBasket();
    vi.spyOn(db, "$transaction").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(
      await actions.confirmBasket(basketInput(coach.teamId as string, id)),
    ).toEqual({ status: "failed" });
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
    const model = await db.articleModel.create({
      data: { name: "Tutus d’été", categoryId: startingCategoryIds.BOTTOM },
    });
    const available = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "7",
      totalQty: 5,
      availableQty: 3,
    });
    const soldOut = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "8",
      totalQty: 2,
      availableQty: 0,
    });
    const archivedVariant = await createVariant(db, {
      articleModelId: model.id,
      sizeValue: "9",
      totalQty: 2,
      availableQty: 2,
    });
    await db.variant.update({
      where: { id: archivedVariant.id },
      data: { archivedAt: new Date() },
    });
    const archivedModel = await db.articleModel.create({
      data: {
        name: "Costume archivé",
        categoryId: startingCategoryIds.TOP,
        archivedAt: new Date(),
      },
    });
    const inArchivedModel = await createVariant(db, {
      articleModelId: archivedModel.id,
      sizeValue: "M",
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
          articleModelName: "Tutus d’été",
          label: "8 ans",
          photoKey: null,
        },
        {
          variantId: available.id,
          bookable: true,
          availableQty: 3,
          articleModelName: "Tutus d’été",
          label: "7 ans",
          photoKey: null,
        },
        {
          variantId: archivedVariant.id,
          bookable: false,
          availableQty: 2,
          articleModelName: "Tutus d’été",
          label: "9 ans",
          photoKey: null,
        },
        {
          variantId: inArchivedModel.id,
          bookable: false,
          availableQty: 4,
          articleModelName: "Costume archivé",
          label: "M",
          photoKey: null,
        },
        {
          variantId: unknown,
          bookable: false,
          availableQty: 0,
          articleModelName: null,
          label: null,
          photoKey: null,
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
