// The phone's filter sheet: its button counts what the draft would show, it
// keeps the filters the list has when it is closed without applying, and the
// applied filters stay in the address (docs/design/redesign/README.md,
// Catalogue and Filters).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import {
  type Accounts,
  closeToasts,
  expect,
  signIn,
  test,
} from "./support/test.ts";

const phone = { width: 390, height: 844 };
const main = (page: Page) => page.getByRole("main");
const sheet = (page: Page) => page.locator("[data-slot='dialog-content']");

async function createModels(accounts: Accounts, token: string) {
  for (let index = 1; index <= 5; index += 1) {
    const model = await accounts.client.costumeModel.create({
      data: {
        name: `Filtre ${String(index).padStart(2, "0")} ${token}`,
        // Two in-stock models are Hauts, one is Bas; the two sold-out models
        // are Hauts too, so they never count.
        categoryId:
          index === 3 ? startingCategoryIds.BOTTOM : startingCategoryIds.TOP,
      },
    });
    await accounts.client.variant.create({
      data: {
        costumeModelId: model.id,
        sizeType: "AGE",
        sizeValue: "7",
        sortOrder: 0,
        totalQty: 2,
        availableQty: index <= 3 ? 2 : 0,
      },
    });
  }
}

test("the filter sheet counts its result, drops availability and discards a closed draft", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const token = randomUUID().slice(0, 8);
  await createModels(accounts, token);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await closeToasts(page);

  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(
    main(page).getByText("3 costumes", { exact: true }),
  ).toBeVisible();
  // An old address that carries `availability` is ignored without an error:
  // the list and its count are unchanged, with no active filter.
  await page.goto(`/portal/catalogue?q=${token}&availability=sold-out`);
  await expect(
    main(page).getByText("3 costumes", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Filtres", exact: true }),
  ).toBeVisible();
  await expect(main(page).getByText("Épuisé", { exact: true })).toHaveCount(0);

  const filters = page.getByRole("button", { name: "Filtres", exact: true });
  await expect(filters).toBeVisible();

  // The sheet has no availability control; its button names how many costumes
  // the draft would show.
  await filters.click();
  await expect(sheet(page)).toBeVisible();
  await expect(
    sheet(page).getByText("Disponibilité", { exact: true }),
  ).toHaveCount(0);
  await expect(
    sheet(page).getByRole("button", { name: "Épuisés", exact: true }),
  ).toHaveCount(0);
  await expect(
    sheet(page).getByRole("button", { name: "Disponibles", exact: true }),
  ).toHaveCount(0);
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir les 3 costumes",
      exact: true,
    }),
  ).toBeVisible();
  await sheet(page).getByRole("button", { name: "7 ans", exact: true }).click();
  await sheet(page)
    .getByRole("button", { name: "Toutes les tailles", exact: true })
    .click();
  await sheet(page).getByRole("button", { name: "Hauts", exact: true }).click();
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir les 2 costumes",
      exact: true,
    }),
  ).toBeVisible();

  // « Effacer » clears every draft filter, and the count follows.
  await sheet(page)
    .getByRole("button", { name: "Effacer", exact: true })
    .click();
  await expect(
    sheet(page).getByRole("button", {
      name: "Toutes les catégories",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    sheet(page).getByRole("button", {
      name: "Toutes les tailles",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir les 3 costumes",
      exact: true,
    }),
  ).toBeVisible();

  // Closing without applying keeps the list and its address, and the next
  // opening starts again from them.
  await sheet(page).getByRole("button", { name: "7 ans", exact: true }).click();
  await sheet(page).getByRole("button", { name: "Fermer" }).click();
  await expect(sheet(page)).toBeHidden();
  expect(new URL(page.url()).searchParams.get("size")).toBeNull();
  await expect(
    main(page).getByText("3 costumes", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Filtres", exact: true }),
  ).toBeVisible();

  await filters.click();
  await expect(
    sheet(page).getByRole("button", { name: "Toutes les tailles" }),
  ).toHaveAttribute("aria-pressed", "true");

  // Applying writes the filters in the address, starts again at the first
  // page, and the button now counts them.
  await sheet(page).getByRole("button", { name: "7 ans", exact: true }).click();
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir les 3 costumes",
      exact: true,
    }),
  ).toBeVisible();
  await sheet(page)
    .getByRole("button", { name: "Voir les 3 costumes", exact: true })
    .click();
  await expect(sheet(page)).toBeHidden();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("size"))
    .toBe("7");
  await expect(
    page.getByRole("button", { name: "Filtres, 1 actif", exact: true }),
  ).toBeVisible();

  // A second filter adds to the first, and both stay in the address without
  // any availability parameter. The count is only the matching in-stock ones.
  await page
    .getByRole("button", { name: "Filtres, 1 actif", exact: true })
    .click();
  await sheet(page).getByRole("button", { name: "Bas", exact: true }).click();
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir le costume",
      exact: true,
    }),
  ).toBeVisible();
  await sheet(page)
    .getByRole("button", { name: "Voir le costume", exact: true })
    .click();
  await expect(sheet(page)).toBeHidden();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("category"))
    .toBe(startingCategoryIds.BOTTOM);
  expect(new URL(page.url()).searchParams.get("availability")).toBeNull();
  await expect(
    main(page).getByText("1 costume", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Filtres, 2 actifs", exact: true }),
  ).toBeVisible();
});
