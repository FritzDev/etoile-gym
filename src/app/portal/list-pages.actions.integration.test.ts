// The shared next-page actions, called directly as anyone on the internet
// could. Each one checks the session and the role itself; a coach cannot read
// an admin list. Only the headers of the request being served are faked:
// sessions and cookies are real.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/list-pages.actions";
import { db } from "@/lib/core/db";
import { encodePageCursor } from "@/lib/core/pagination";
import {
  cookieOf,
  createAccount,
  sendSignIn,
} from "../../../tests/support/auth-requests";
import { emptyDatabase } from "../../../tests/support/empty-database";

const incoming = vi.hoisted(() => ({ cookie: "" }));
const perRequest = new AsyncLocalStorage<string>();
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: perRequest.getStore() ?? incoming.cookie }),
}));

beforeEach(async () => {
  incoming.cookie = "";
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

let address = 0;
function nextAddress() {
  address += 1;
  return `198.22.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signedIn(role: "ADMIN" | "COACH") {
  const user = await createAccount({ role });
  const response = await sendSignIn(user.email, user.password, {
    ip: nextAddress(),
  });
  incoming.cookie = cookieOf(response);
  return user;
}

const future = encodePageCursor({
  key: [new Date("2999-01-01T00:00:00.000Z")],
  id: "0",
});
const start = encodePageCursor({ key: [""], id: "0" });
const colourStart = encodePageCursor({ key: [0, ""], id: "0" });
const lossFuture = encodePageCursor({
  key: [new Date("2999-01-01T00:00:00.000Z"), "", 0],
  id: "0",
});

const adminLoads = [
  [
    "loadAccountsPage",
    actions.loadAccountsPage,
    { cursor: start, filters: { search: "", role: "all" } },
  ],
  [
    "loadTeamsPage",
    actions.loadTeamsPage,
    { cursor: start, filters: { search: "", state: "all" } },
  ],
  [
    "loadTeamAccountsPage",
    actions.loadTeamAccountsPage,
    { cursor: start, filters: { teamId: randomUUID(), search: "" } },
  ],
  [
    "loadColoursPage",
    actions.loadColoursPage,
    { cursor: colourStart, filters: { search: "", state: "all" } },
  ],
  [
    "loadModelsPage",
    actions.loadModelsPage,
    { cursor: start, filters: { search: "", category: null } },
  ],
  [
    "loadArchivedModelsPage",
    actions.loadArchivedModelsPage,
    { cursor: start, filters: { search: "", category: null } },
  ],
  [
    "loadAdminReservationsPage",
    actions.loadAdminReservationsPage,
    {
      cursor: future,
      filters: { search: "", status: null, teamId: null },
    },
  ],
  [
    "loadLossesPage",
    actions.loadLossesPage,
    { cursor: lossFuture, filters: { search: "" } },
  ],
] as const;

const myReservationLoad = [
  "loadMyReservationsPage",
  actions.loadMyReservationsPage,
  {
    cursor: future,
    filters: { search: "", status: null },
  },
] as const;

describe("the list page actions", () => {
  test.each(adminLoads)(
    "%s refuses a visitor and a coach, and serves an admin",
    async (_name, load, input) => {
      expect(await load(input)).toEqual({ status: "refused" });

      await signedIn("COACH");
      expect(await load(input)).toEqual({ status: "refused" });

      await signedIn("ADMIN");
      const result = await load(input);
      expect(result.status).toBe("ok");
    },
  );

  test.each([...adminLoads, myReservationLoad])(
    "%s refuses a shape or a cursor the browser could invent",
    async (_name, load, input) => {
      await signedIn("ADMIN");

      expect(await load({})).toEqual({ status: "invalid" });
      expect(
        await load({ cursor: "not a cursor", filters: input.filters }),
      ).toEqual({ status: "invalid" });
    },
  );

  test("refuses a cursor whose values do not have the order's kinds", async () => {
    await signedIn("ADMIN");

    expect(
      (
        await actions.loadLossesPage({
          cursor: future,
          filters: { search: "" },
        })
      ).status,
    ).toBe("invalid");
    expect(
      (
        await actions.loadAdminReservationsPage({
          cursor: start,
          filters: { search: "", status: null, teamId: null },
        })
      ).status,
    ).toBe("invalid");
    expect(
      (
        await actions.loadAccountsPage({
          cursor: colourStart,
          filters: { search: "", role: "all" },
        })
      ).status,
    ).toBe("invalid");
  });

  test("reads the non-default filter values too", async () => {
    await signedIn("ADMIN");

    const filters = { search: "a", category: "TOP" as const };
    expect(
      (await actions.loadModelsPage({ cursor: start, filters })).status,
    ).toBe("ok");
    expect(
      (await actions.loadArchivedModelsPage({ cursor: start, filters })).status,
    ).toBe("ok");
    expect(
      (
        await actions.loadAdminReservationsPage({
          cursor: future,
          filters: {
            search: "a",
            status: "RESERVED",
            teamId: randomUUID(),
          },
        })
      ).status,
    ).toBe("ok");
    expect(
      (
        await actions.loadMyReservationsPage({
          cursor: future,
          filters: { search: "a", status: "RESERVED" },
        })
      ).status,
    ).toBe("ok");
  });

  test("the coached list refuses a visitor and serves a coach", async () => {
    const input = {
      cursor: future,
      filters: { search: "", status: null },
    };
    expect(await actions.loadMyReservationsPage(input)).toEqual({
      status: "refused",
    });

    await signedIn("COACH");
    const result = await actions.loadMyReservationsPage(input);
    expect(result).toMatchObject({
      status: "ok",
      items: [],
      nextCursor: null,
    });
  });

  test.each([
    undefined,
    null,
    "text",
    [],
    {},
    { cursor: "", filters: {} },
    { cursor: "not a cursor", filters: {} },
    { cursor: start, filters: { search: "x".repeat(101) } },
    { cursor: start, filters: { search: "", role: "OWNER" } },
  ])("refuses an input the browser could invent: %j", async (input) => {
    await signedIn("ADMIN");

    expect(await actions.loadAccountsPage(input)).toEqual({
      status: "invalid",
    });
  });
});
