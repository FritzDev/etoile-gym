// The colour actions, called directly as anyone on the internet could. Only
// the headers of the request being served are faked: sessions and cookies are
// real.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/manage/colours/actions";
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
  return `198.24.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const response = await sendSignIn(user.email, user.password, {
    ip: nextAddress(),
  });
  incoming.cookie = cookieOf(response);
  return user;
}

async function created(name = `Couleur ${randomUUID()}`) {
  const result = await actions.createColour({
    name,
    hex: "#123456",
    sortOrder: 20,
  });
  if (result.status !== "created") {
    throw new Error(result.status);
  }
  return result;
}

test("exports only the colour actions", () => {
  expect(Object.keys(actions).sort()).toEqual([
    "createColour",
    "deactivateColour",
    "reactivateColour",
    "updateColour",
  ]);
});

describe("who may call the colour actions", () => {
  test.each([
    ["a visitor", async () => {}, "signed-out"],
    ["a coach", () => signedIn("COACH"), "forbidden"],
  ])("%s is refused, and nothing changes", async (_who, become, status) => {
    await become();

    expect(
      await actions.createColour({
        name: `Couleur ${randomUUID()}`,
        hex: "#123456",
        sortOrder: 20,
      }),
    ).toEqual({ status });
    expect(
      await actions.updateColour({
        colourId: randomUUID(),
        name: "Minimes",
        hex: "#123456",
        sortOrder: 20,
      }),
    ).toEqual({ status });
    expect(await actions.deactivateColour({ colourId: randomUUID() })).toEqual({
      status,
    });
    expect(await actions.reactivateColour({ colourId: randomUUID() })).toEqual({
      status,
    });
    expect(await db.colour.count()).toBe(17);
  });
});

describe("an admin creates, renames, deactivates and reactivates", () => {
  test("a colour", async () => {
    await signedIn("ADMIN");

    const result = await actions.createColour({
      name: "  Rouge\u200B cerise  ",
      hex: " #ABCDEF ",
      sortOrder: "3",
    });

    expect(result).toMatchObject({ status: "created" });
    expect(
      await db.colour.findFirstOrThrow({ where: { name: "Rouge cerise" } }),
    ).toMatchObject({ hex: "#abcdef", sortOrder: 3 });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("a colour, until it is deactivated and reactivated again", async () => {
    await signedIn("ADMIN");
    const { colourId } = await created();

    expect(
      await actions.updateColour({
        colourId,
        name: `Renommée ${randomUUID()}`,
        hex: "#654321",
        sortOrder: 2,
      }),
    ).toEqual({ status: "updated" });
    expect(await actions.deactivateColour({ colourId })).toEqual({
      status: "deactivated",
    });
    expect(await actions.deactivateColour({ colourId })).toEqual({
      status: "already-deactivated",
    });
    expect(await actions.reactivateColour({ colourId })).toEqual({
      status: "reactivated",
    });
    expect(await actions.reactivateColour({ colourId })).toEqual({
      status: "not-deactivated",
    });
  });

  test("refuses a name already used, and a colour that does not exist", async () => {
    await signedIn("ADMIN");
    const first = await created("Rouge cerise");
    await created("Rouge framboise");

    expect(
      await actions.createColour({
        name: "ROUGE CERISE",
        hex: "#123456",
        sortOrder: 20,
      }),
    ).toMatchObject({
      status: "name-taken",
      deactivated: false,
      colourId: first.colourId,
    });
    expect(
      await actions.updateColour({
        colourId: randomUUID(),
        name: "Rouge cerise",
        hex: "#123456",
        sortOrder: 20,
      }),
    ).toEqual({ status: "not-found" });
    expect(await actions.deactivateColour({ colourId: randomUUID() })).toEqual({
      status: "not-found",
    });
    expect(await actions.reactivateColour({ colourId: randomUUID() })).toEqual({
      status: "not-found",
    });
  });

  test("explains an invalid field, and saves nothing", async () => {
    await signedIn("ADMIN");
    const { colourId } = await created();

    expect(
      await actions.createColour({ name: " ", hex: "nope", sortOrder: "1" }),
    ).toEqual({
      status: "invalid-fields",
      errors: {
        name: "Saisissez le nom de la couleur.",
        hex: "Choisissez une nuance au format #rrggbb.",
      },
    });
    expect(
      await actions.updateColour({
        colourId,
        name: "",
        hex: "#123456",
        sortOrder: 1,
      }),
    ).toEqual({
      status: "invalid-fields",
      errors: { name: "Saisissez le nom de la couleur." },
    });
    expect(
      await actions.updateColour({
        colourId: "x",
        name: "Rouge",
        hex: "#123456",
        sortOrder: 1,
      }),
    ).toEqual({ status: "invalid" });
    expect(await actions.deactivateColour("x")).toEqual({ status: "invalid" });
  });

  test("answers a database failure without saying what it was", async () => {
    await signedIn("ADMIN");
    vi.spyOn(db, "$transaction").mockRejectedValueOnce(
      new Error("connection lost"),
    );

    expect(
      await actions.createColour({
        name: "Rouge cerise",
        hex: "#123456",
        sortOrder: 1,
      }),
    ).toEqual({ status: "failed" });
  });
});
