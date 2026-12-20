// The catalogue on a phone: it reads one page at a time, scrolls to the next
// without a duplicate or a gap, and comes back to the same place after a model.

import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import { type Accounts, expect, signIn, test, toast } from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const cards = (page: Page) => main(page).getByRole("listitem");

async function createModels(
  accounts: Accounts,
  token: string,
  prefix: string,
  count: number,
) {
  for (let index = 1; index <= count; index += 1) {
    const model = await accounts.client.articleModel.create({
      data: {
        name: `${prefix} ${String(index).padStart(2, "0")} ${token}`,
        categoryId: startingCategoryIds.TOP,
      },
    });
    await accounts.client.variant.create({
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

async function openCatalogue(page: Page, token: string) {
  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Catalogue" }),
  ).toBeVisible();
  await expect(page.getByLabel("Nom de l’article")).toHaveValue(token);
}

test("the catalogue reads pages and scrolls without a duplicate or a gap", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await createModels(accounts, token, "Pagination", 25);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await openCatalogue(page, token);

  // The first request brought one page, and says there is another one.
  await expect(cards(page)).toHaveCount(20);
  const more = main(page).getByRole("link", { name: "Voir plus" });
  await expect(more).toBeVisible();
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();

  // A row arrives on each side of the cursor: the one before it must not
  // repeat a row nor hide one, the one after it belongs to the next page.
  for (const name of [`Aaa avant ${token}`, `Zzz après ${token}`]) {
    const model = await accounts.client.articleModel.create({
      data: { name, categoryId: startingCategoryIds.TOP },
    });
    await accounts.client.variant.create({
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

  // Nearing the bottom loads the next page.
  await more.scrollIntoViewIfNeeded();
  await expect(cards(page)).toHaveCount(26);
  await expect(
    main(page).getByText(`Aaa avant ${token}`, { exact: true }),
  ).toHaveCount(0);
  await expect(
    main(page).getByText(`Zzz après ${token}`, { exact: true }),
  ).toHaveCount(1);
  for (let index = 1; index <= 25; index += 1) {
    const name = `Pagination ${String(index).padStart(2, "0")} ${token}`;
    await expect(main(page).getByText(name, { exact: true })).toHaveCount(1);
  }
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
});

test("a failed page offers « Réessayer » in its toast", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await createModels(accounts, token, "Reprise", 25);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await openCatalogue(page, token);

  let failed = false;
  await page.route(
    (url) => url.pathname === "/portal/catalogue",
    async (route) => {
      if (route.request().method() === "POST" && !failed) {
        failed = true;
        await route.fulfill({ status: 500 });
        return;
      }
      await route.continue();
    },
  );

  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  const message = "La suite du catalogue n’a pas pu se charger.";
  await expect(toast(page, message)).toBeVisible();
  expect(failed).toBe(true);
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();

  // The toast's own action asks again, without looking for the link below.
  await page
    .getByRole("region", { name: "Notifications" })
    .getByRole("button", { name: "Réessayer" })
    .click();
  await expect(cards(page)).toHaveCount(25);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(toast(page, message)).toHaveCount(0);
});

test("applying the same filters again reads the first page again", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await createModels(accounts, token, "Filtres", 25);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await openCatalogue(page, token);

  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect(cards(page)).toHaveCount(25);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");

  // A model leaves the catalogue while the coach reads the second page: the
  // same filters must read the stock again, not keep what this screen loaded.
  await accounts.client.articleModel.updateMany({
    where: { name: `Filtres 01 ${token}` },
    data: { archivedAt: new Date() },
  });
  await main(page).getByRole("button", { name: "Rechercher" }).click();

  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBeNull();
  await expect(cards(page)).toHaveCount(20);
  await expect(
    main(page).getByText(`Filtres 01 ${token}`, { exact: true }),
  ).toHaveCount(0);
});

test("a page that answers after a fresh read is dropped", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await createModels(accounts, token, "Course", 25);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await openCatalogue(page, token);
  await expect(cards(page)).toHaveCount(20);

  // Hold the next page's answer so the coach can re-apply the same filters
  // while that page is on its way.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let intercepted = false;
  await page.route(
    (url) => url.pathname === "/portal/catalogue",
    async (route) => {
      if (route.request().method() === "POST") {
        intercepted = true;
        await held;
      }
      await route.continue();
    },
  );
  const answer = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );

  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect.poll(() => intercepted).toBe(true);
  // The held page is what the skeleton is standing in for.
  await expect(main(page).getByText("Chargement de la suite…")).toBeVisible();

  // The same filters read the first page again while the page is in flight.
  await main(page).getByRole("button", { name: "Rechercher" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBeNull();
  await expect(cards(page)).toHaveCount(20);
  // The fresh read replaced the list: the skeleton is gone, so the reset has
  // been rendered, not merely the address changed.
  await expect(main(page).getByText("Chargement de la suite…")).toHaveCount(0);

  // The old answer belongs to the list that is gone: it must neither append
  // its rows nor advance the address.
  release();
  await answer;
  await page.waitForTimeout(1000);
  await expect(cards(page)).toHaveCount(20);
  await expect(
    main(page).getByText(`Course 21 ${token}`, { exact: true }),
  ).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBeNull();
});

test("« Voir plus » is a real link to the next page", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await createModels(accounts, token, "Sans script", 25);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await openCatalogue(page, token);

  const more = main(page).getByRole("link", { name: "Voir plus" });
  await expect(more).toBeVisible();
  const href = await more.getAttribute("href");
  expect(href).toContain("p=2");

  // The address works on its own: a full document load shows the page the
  // link names, without the list's client-side loader.
  await page.goto(href ?? "");
  await expect(main(page).getByRole("listitem")).toHaveCount(25);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
});

test("a coach comes back to the same filters, pages and place", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await createModels(accounts, token, "Retour", 25);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await openCatalogue(page, token);

  await expect(cards(page)).toHaveCount(20);
  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect(cards(page)).toHaveCount(25);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");

  const last = main(page)
    .getByRole("link")
    .filter({ hasText: `Retour 25 ${token}` });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  // The phone's floating basket button covers the bottom of a card: tap its
  // top corner, as a finger would after a small scroll.
  await last.click({ position: { x: 16, y: 16 } });
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: `Retour 25 ${token}`,
    }),
  ).toBeVisible();

  await page.goBack();

  // The address, the filters, the loaded pages and the place are all back.
  await expect(page.getByLabel("Nom de l’article")).toHaveValue(token);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(cards(page)).toHaveCount(25);
  await expect(last).toBeInViewport();

  // The detail's own « Catalogue » link comes back to the same list too.
  await last.click({ position: { x: 16, y: 16 } });
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: `Retour 25 ${token}`,
    }),
  ).toBeVisible();
  await main(page).getByRole("link", { name: "Catalogue" }).click();
  await expect(page.getByLabel("Nom de l’article")).toHaveValue(token);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(cards(page)).toHaveCount(25);
});
