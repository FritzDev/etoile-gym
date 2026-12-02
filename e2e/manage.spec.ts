// The management screen groups its tools into three titled sections, and the
// menu keeps only Gestion (docs/DECISIONS.md, 046).
import type { Page } from "@playwright/test";
import {
  type Accounts,
  expect,
  expectNoSidewaysScroll,
  signIn,
  test,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const menu = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Menu principal" })
    .getByRole("link", { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
// Next.js keeps the pages left behind in the document, hidden.
const manageLink = (page: Page, name: string) =>
  main(page)
    .getByRole("link", { name: new RegExp(`^${name}`) })
    .filter({ visible: true });

async function openManage(page: Page, accounts: Accounts) {
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));
  await menu(page, "Gestion").click();
  await expect(heading(page, "Gestion")).toBeVisible();
}

test("Gestion groups its pages into three sections and keeps the menu short", async ({
  page,
  accounts,
}) => {
  await openManage(page, accounts);

  await expect(
    page.getByRole("navigation", { name: "Menu principal" }).getByRole("link"),
  ).toHaveText(["Accueil", "Catalogue", "Panier", "Réservations", "Gestion"]);
  await expect(menu(page, "Gestion")).toHaveAttribute("aria-current", "page");

  const groups = main(page).locator("details").filter({ visible: true });
  await expect(groups).toHaveCount(3);
  await expect(
    main(page).getByRole("heading", { level: 2 }).filter({ visible: true }),
  ).toHaveText(["Comptes et équipes", "Catalogue et couleurs", "Réservations"]);

  // Every entry of the old flat list is still there, under its section.
  const links = [
    ["Comptes", "/portal/manage/accounts"],
    ["Équipes", "/portal/manage/teams"],
    ["Catalogue", "/portal/manage/catalogue"],
    ["Couleurs", "/portal/manage/colours"],
    ["Période de réservation", "/portal/manage/booking-window"],
    ["Réservations", "/portal/manage/reservations"],
    ["Manquants ou abîmés", "/portal/manage/losses"],
  ] as const;
  for (const [name, href] of links) {
    await expect(manageLink(page, name)).toHaveAttribute("href", href);
  }
  // The three sections are readable on a phone, with the text on one column.
  await expectNoSidewaysScroll(page);
});

test("each section is a disclosure that works from the keyboard", async ({
  page,
  accounts,
}) => {
  await openManage(page, accounts);

  const group = main(page)
    .locator("details")
    .filter({ visible: true })
    .filter({ hasText: "Comptes et équipes" });
  const summary = group.locator("summary").filter({ visible: true });

  await expect(group).toHaveAttribute("open", "");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(group).not.toHaveAttribute("open", "");
  await expect(manageLink(page, "Comptes")).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(group).toHaveAttribute("open", "");
  await expect(manageLink(page, "Comptes")).toBeVisible();
});

test("every section leads to its pages", async ({ page, accounts }) => {
  await openManage(page, accounts);

  const pages = [
    ["Comptes", "Comptes"],
    ["Équipes", "Équipes"],
    ["Catalogue", "Catalogue"],
    ["Couleurs", "Couleurs"],
    ["Période de réservation", "Période de réservation"],
    ["Réservations", "Réservations"],
    ["Manquants ou abîmés", "Manquants ou abîmés"],
  ] as const;
  for (const [linkName, title] of pages) {
    await menu(page, "Gestion").click();
    await manageLink(page, linkName).click();
    await expect(heading(page, title)).toBeVisible();
    await expect(menu(page, "Gestion")).toHaveAttribute("aria-current", "true");
    await expectNoSidewaysScroll(page);
  }
});
