// The user guide: every account opens it from the account menu, and admins
// also see their own part. Its screenshots load and the page fits a phone.
import type { Page } from "@playwright/test";
import {
  accountDialog,
  expect,
  expectNoSidewaysScroll,
  openAccountMenu,
  signIn,
  test,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const part = (page: Page, name: string) =>
  main(page).getByRole("heading", { level: 2, name });

async function openGuide(page: Page) {
  await openAccountMenu(page);
  await accountDialog(page)
    .getByRole("link", { name: "Guide d’utilisation" })
    .click();
  await expect(accountDialog(page)).toBeHidden();
  await expect(
    main(page).getByRole("heading", {
      level: 1,
      name: "Guide d’utilisation",
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Guide d’utilisation · Etoile Gym");
}

async function expectImagesLoaded(page: Page, count: number) {
  const images = main(page).locator("img");
  await expect(images).toHaveCount(count);
  for (const image of await images.all()) {
    await expect(image).not.toHaveAttribute("alt", "");
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => element.naturalWidth),
      )
      .toBeGreaterThan(0);
  }
}

test("a coach reads the coaches' part of the guide only", async ({
  page,
  accounts,
}) => {
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await openGuide(page);

  await expect(part(page, "Coachs")).toBeVisible();
  await expect(part(page, "Gestionnaires")).toHaveCount(0);
  await expect(
    main(page).getByRole("heading", { level: 3, name: "Activer votre compte" }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("heading", { level: 3, name: "Ajouter un compte" }),
  ).toHaveCount(0);
  await expectImagesLoaded(page, 4);
  await expectNoSidewaysScroll(page);

  // A focused screen: its back link leads home.
  await main(page).getByRole("link", { name: "Accueil" }).click();
  await expect(page).toHaveURL("/portal");
});

test("an admin reads both parts of the guide", async ({ page, accounts }) => {
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));
  await openGuide(page);

  await expect(part(page, "Coachs")).toBeVisible();
  await expect(part(page, "Gestionnaires")).toBeVisible();
  await expect(
    main(page).getByRole("heading", {
      level: 3,
      name: "Enregistrer le retour",
    }),
  ).toBeVisible();
  await expectImagesLoaded(page, 8);
  await expectNoSidewaysScroll(page);
});

test("the guide sends a visitor to sign-in", async ({ page }) => {
  await page.goto("/portal/guide");
  await expect(page).toHaveURL("/sign-in");
});
