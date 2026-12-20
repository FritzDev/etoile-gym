// The category actions, called directly as anyone on the internet could. Only
// the headers of the request being served are faked: sessions and cookies are
// real.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as actions from "@/app/portal/manage/categories/actions";
import { startingCategories } from "@/lib/catalogue/categories";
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

async function created(name = `Catégorie ${randomUUID()}`) {
  const result = await actions.createCategory({ name, symbol: "🧢" });
  if (result.status !== "created") {
    throw new Error(result.status);
  }
  return result;
}

test("exports only the category actions", () => {
  expect(Object.keys(actions).sort()).toEqual([
    "createCategory",
    "deactivateCategory",
    "moveCategory",
    "reactivateCategory",
    "updateCategory",
  ]);
});

describe("who may call the category actions", () => {
  test.each([
    ["a visitor", async () => {}, "signed-out"],
    ["a coach", () => signedIn("COACH"), "forbidden"],
  ])("%s is refused, and nothing changes", async (_who, become, status) => {
    await become();

    expect(
      await actions.createCategory({
        name: `Catégorie ${randomUUID()}`,
        symbol: "🧢",
      }),
    ).toEqual({ status });
    expect(
      await actions.updateCategory({
        categoryId: randomUUID(),
        name: "Minimes",
        symbol: "🧢",
      }),
    ).toEqual({ status });
    expect(
      await actions.deactivateCategory({ categoryId: randomUUID() }),
    ).toEqual({ status });
    expect(
      await actions.reactivateCategory({ categoryId: randomUUID() }),
    ).toEqual({ status });
    expect(
      await actions.moveCategory({ categoryId: randomUUID(), direction: "up" }),
    ).toEqual({ status });
    expect(await db.articleCategory.count()).toBe(startingCategories.length);
  });
});

describe("an admin creates, renames, reorders, deactivates and reactivates", () => {
  test("a category, with the symbol trimmed of spaces", async () => {
    await signedIn("ADMIN");

    const result = await actions.createCategory({
      name: "  Chapeaux\u200B\u00A0 fleuris ",
      symbol: " 🎩 ",
    });

    expect(result).toMatchObject({ status: "created" });
    expect(
      await db.articleCategory.findFirstOrThrow({
        where: { name: "Chapeaux fleuris" },
      }),
    ).toMatchObject({ symbol: "🎩" });
    // A new category goes last (docs/DECISIONS.md, 067).
    expect(
      await db.articleCategory.findFirstOrThrow({
        where: { name: "Chapeaux fleuris" },
      }),
    ).toMatchObject({ sortOrder: startingCategories.length });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("a category, until it is deactivated and reactivated again", async () => {
    await signedIn("ADMIN");
    const { categoryId } = await created();

    expect(
      await actions.updateCategory({
        categoryId,
        name: "Chapeaux fleuris",
        symbol: "👒",
      }),
    ).toEqual({ status: "updated" });
    // The creation's refresh is counted too: this screen always re-reads its
    // rows after an answer.
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(
      await db.articleCategory.findFirstOrThrow({ where: { id: categoryId } }),
    ).toMatchObject({ name: "Chapeaux fleuris", symbol: "👒" });

    expect(await actions.deactivateCategory({ categoryId })).toEqual({
      status: "deactivated",
    });
    expect(
      await db.articleCategory.findFirstOrThrow({ where: { id: categoryId } }),
    ).toMatchObject({ deactivatedAt: expect.any(Date) });

    expect(await actions.deactivateCategory({ categoryId })).toEqual({
      status: "already-deactivated",
    });
    expect(await actions.reactivateCategory({ categoryId })).toEqual({
      status: "reactivated",
    });
    expect(await actions.reactivateCategory({ categoryId })).toEqual({
      status: "not-deactivated",
    });
  });

  test("a rename that takes another category's name is refused in French", async () => {
    await signedIn("ADMIN");
    const first = `Bas ${randomUUID()}`;
    const second = `Hauts ${randomUUID()}`;
    await created(first);
    const { categoryId } = await created(second);

    // The starting row's name, and another admin row's name in another case.
    expect(
      await actions.createCategory({ name: "Bas", symbol: "👖" }),
    ).toMatchObject({ status: "name-taken", deactivated: false });
    expect(
      await actions.updateCategory({
        categoryId,
        name: first.toLocaleUpperCase("fr"),
        symbol: "👖",
      }),
    ).toMatchObject({ status: "name-taken", deactivated: false });
    // The row keeps its name.
    expect(
      await db.articleCategory.findFirstOrThrow({ where: { id: categoryId } }),
    ).toMatchObject({ name: second });
  });

  test("moves a category up, and refuses to move past either end", async () => {
    await signedIn("ADMIN");
    const { categoryId } = await created();

    expect(await actions.moveCategory({ categoryId, direction: "up" })).toEqual(
      { status: "moved" },
    );
    // The creation's refresh is counted too.
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(
      await actions.moveCategory({
        categoryId: startingCategories[0]?.id ?? "",
        direction: "up",
      }),
    ).toEqual({ status: "first-category" });
    expect(
      await actions.moveCategory({ categoryId, direction: "down" }),
    ).toEqual({ status: "moved" });
    expect(
      await actions.moveCategory({ categoryId, direction: "down" }),
    ).toEqual({ status: "last-category" });
  });

  test.each([
    ["no name", { symbol: "🧢" }],
    ["a blank name", { name: " ", symbol: "🧢" }],
    ["no symbol", { name: "Chapeaux" }],
    ["a symbol that is not one emoji", { name: "Chapeaux", symbol: "🎀🎀" }],
  ])("refuses a creation with %s", async (_case, input) => {
    await signedIn("ADMIN");

    const result = await actions.createCategory(input);
    expect(result.status).toBe("invalid-fields");
    if (result.status === "invalid-fields") {
      expect(Object.values(result.errors).length).toBeGreaterThan(0);
      for (const message of Object.values(result.errors)) {
        expect(message).not.toBe("");
      }
    }
    expect(await db.articleCategory.count()).toBe(startingCategories.length);
  });

  test("refuses a creation that is not an object", async () => {
    await signedIn("ADMIN");

    // No field can be named, so the form must not be told one is: the request
    // itself was invalid.
    expect(await actions.createCategory(null)).toEqual({ status: "invalid" });
    expect(await db.articleCategory.count()).toBe(startingCategories.length);
  });

  test("refuses an update of an unknown category", async () => {
    await signedIn("ADMIN");

    expect(
      await actions.updateCategory({
        categoryId: randomUUID(),
        name: "Inconnue",
        symbol: "🎀",
      }),
    ).toEqual({ status: "not-found" });
  });

  test("refuses a move without a direction, and a state change without an id", async () => {
    await signedIn("ADMIN");

    expect(await actions.moveCategory({ categoryId: randomUUID() })).toEqual({
      status: "invalid",
    });
    expect(
      await actions.moveCategory({
        categoryId: randomUUID(),
        direction: "sideways",
      }),
    ).toEqual({ status: "invalid" });
    expect(await actions.deactivateCategory({ categoryId: "1" })).toEqual({
      status: "invalid",
    });
    expect(await actions.reactivateCategory({})).toEqual({ status: "invalid" });
  });
});
