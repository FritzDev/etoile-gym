// The catalogue's next-page action, called directly as anyone on the internet
// could. Only the headers of the request being served are faked: sessions and
// cookies are real.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  countCatalogueResults,
  loadCataloguePage,
} from "@/app/portal/catalogue/actions";
import { parseCatalogueFilters } from "@/lib/catalogue/catalogue-browse";
import { startingCategoryIds } from "@/lib/catalogue/categories";
import { db } from "@/lib/core/db";
import { encodePageCursor } from "@/lib/core/pagination";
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

beforeEach(async () => {
  incoming.cookie = "";
  await emptyDatabase(db);
});
afterEach(() => vi.restoreAllMocks());

let address = 0;
function nextAddress() {
  address += 1;
  return `198.21.${Math.floor(address / 250)}.${(address % 250) + 1}`;
}

async function signedIn() {
  const user = await createAccount({ role: "COACH" });
  const response = await sendSignIn(user.email, user.password, {
    ip: nextAddress(),
  });
  incoming.cookie = cookieOf(response);
  return user;
}

const firstCursor = encodePageCursor({ key: [""], id: "0" });

function input(cursor = firstCursor, filters = parseCatalogueFilters({})) {
  return { cursor, filters };
}

async function createModels(count: number) {
  for (let index = 1; index <= count; index += 1) {
    const model = await db.articleModel.create({
      data: {
        name: `Costume ${String(index).padStart(2, "0")}`,
        categoryId: startingCategoryIds.TOP,
      },
    });
    await db.variant.create({
      data: {
        articleModelId: model.id,
        sizeType: "AGE",
        sizeValue: "7",
        sortOrder: 0,
        totalQty: 2,
        availableQty: 2,
      },
    });
  }
}

describe("loadCataloguePage", () => {
  test("refuses a visitor who is not signed in", async () => {
    expect(await loadCataloguePage(input())).toEqual({ status: "refused" });
  });

  test("reads the page after the cursor, for a signed-in coach", async () => {
    await signedIn();
    await createModels(22);

    const result = await loadCataloguePage(input());

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.items).toHaveLength(20);
      expect(result.nextCursor).not.toBeNull();

      const next = await loadCataloguePage(
        input(result.nextCursor ?? undefined),
      );
      expect(next.status).toBe("ok");
      if (next.status === "ok") {
        expect(next.items.map(({ name }) => name)).toEqual([
          "Costume 21",
          "Costume 22",
        ]);
        expect(next.nextCursor).toBeNull();
      }
    }
  });

  test("applies the filters the screen holds", async () => {
    await signedIn();
    await createModels(3);

    const result = await loadCataloguePage(
      input(firstCursor, parseCatalogueFilters({ q: "costume 02" })),
    );

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.items.map(({ name }) => name)).toEqual(["Costume 02"]);
    }
  });

  test.each([
    undefined,
    null,
    "text",
    [],
    {},
    { cursor: "", filters: parseCatalogueFilters({}) },
    { cursor: "not a cursor", filters: parseCatalogueFilters({}) },
    {
      cursor: firstCursor,
      filters: { ...parseCatalogueFilters({}), category: "SHOES" },
    },
    {
      cursor: firstCursor,
      filters: { ...parseCatalogueFilters({}), colors: ["not-an-id"] },
    },
    {
      cursor: firstCursor,
      filters: { ...parseCatalogueFilters({}), search: "x".repeat(101) },
    },
  ])("refuses an input the browser could invent: %j", async (value) => {
    await signedIn();

    expect(await loadCataloguePage(value)).toEqual({ status: "invalid" });
  });

  test("finds nothing for a page with no matching model", async () => {
    await signedIn();
    await createModels(1);

    const result = await loadCataloguePage(
      input(firstCursor, parseCatalogueFilters({ q: randomUUID() })),
    );

    expect(result).toEqual({ status: "ok", items: [], nextCursor: null });
  });
});

describe("countCatalogueResults", () => {
  test("refuses a visitor who is not signed in", async () => {
    expect(
      await countCatalogueResults({ filters: parseCatalogueFilters({}) }),
    ).toEqual({ status: "refused" });
  });

  test("counts every model the filters match", async () => {
    await signedIn();
    await createModels(3);

    expect(
      await countCatalogueResults({ filters: parseCatalogueFilters({}) }),
    ).toEqual({ status: "ok", count: 3 });
    expect(
      await countCatalogueResults({
        filters: parseCatalogueFilters({ q: "costume 02" }),
      }),
    ).toEqual({ status: "ok", count: 1 });
  });

  test.each([
    undefined,
    null,
    {},
    { filters: { ...parseCatalogueFilters({}), search: "x".repeat(101) } },
  ])("refuses an input the browser could invent: %j", async (value) => {
    await signedIn();

    expect(await countCatalogueResults(value)).toEqual({ status: "invalid" });
  });
});
