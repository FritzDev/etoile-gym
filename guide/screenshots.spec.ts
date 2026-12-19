// `pnpm guide:screenshots`: the phone screenshots of the user guide
// (src/app/portal/guide/). It walks through each step on invented data, in the
// emptied end-to-end database, and saves one PNG per step. Not a test: run it
// again when a screen the guide shows changes. The activation link is only
// opened through e2e/support/links.ts, and it is masked where it is shown.
import { resolve } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { openLink } from "../e2e/support/links.ts";
import {
  type Accounts,
  addArticleToBasket,
  closeToasts,
  expect,
  reservationsLink,
  signIn,
  signOut,
  type TestUser,
  test,
  toast,
} from "../e2e/support/test.ts";
import { startingColourIds } from "../src/lib/catalogue/colors.ts";
import { seedArticles, seedTeams } from "../src/lib/seed/seed-data.ts";
import { phone as phoneDevice } from "./phone.ts";

const imagesDir = resolve("src/app/portal/guide/images");
const day = 24 * 60 * 60 * 1000;

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string) =>
  main(page).getByRole("heading", { level: 1, name });
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");

// The screen as a phone shows it, with `target` in the middle and no toast.
async function shot(
  page: Page,
  name: string,
  target: Locator,
  mask: Locator[] = [],
) {
  await closeToasts(page);
  await target.evaluate((element) =>
    element.scrollIntoView({ block: "center" }),
  );
  await page.screenshot({
    path: resolve(imagesDir, `${name}.png`),
    animations: "disabled",
    caret: "hide",
    mask,
    maskColor: "#d9dee8",
  });
}

// The articles of the development seed, with their colours, all in stock.
async function addCatalogue(accounts: Accounts) {
  const { client } = accounts;
  await client.articleModel.createMany({
    data: seedArticles.map(({ id, name, categoryId }) => ({
      id,
      name,
      categoryId,
    })),
  });
  await client.variant.createMany({
    data: seedArticles.flatMap((model) =>
      model.variants.map((variant) => ({
        ...variant,
        articleModelId: model.id,
        availableQty: variant.totalQty,
      })),
    ),
  });
  await client.articleModelColour.createMany({
    data: seedArticles.flatMap((model) =>
      model.colours.map((key) => ({
        articleModelId: model.id,
        colourId: startingColourIds[key],
      })),
    ),
  });
}

async function openBookingWindow(accounts: Accounts) {
  const now = Date.now();
  const period = {
    opensAt: new Date(now - day),
    closesAt: new Date(now + 14 * day),
    closedAt: null,
  };
  await accounts.client.bookingWindow.upsert({
    where: { id: 1 },
    update: period,
    create: { id: 1, ...period },
  });
}

async function named(accounts: Accounts, user: TestUser, name: string) {
  await accounts.client.user.update({ where: { id: user.id }, data: { name } });
  return { ...user, name };
}

async function addToBasket(
  page: Page,
  modelId: string,
  label: string,
  quantity: number,
) {
  await page.goto(`/portal/catalogue/${modelId}`);
  await addArticleToBasket(page, label, quantity);
  await expect(
    toast(page, `Ajouté au panier : ${label} × ${quantity}.`).last(),
  ).toBeVisible();
}

function seedModel(name: string) {
  const model = seedArticles.find((article) => article.name === name);
  if (!model) {
    throw new Error(`the seed has no article named ${name}`);
  }
  return model;
}

test("screenshots of the user guide", async ({ page, accounts, browser }) => {
  test.setTimeout(180_000);
  await addCatalogue(accounts);
  await openBookingWindow(accounts);
  const coach = await named(
    accounts,
    await accounts.newUser({ role: "COACH" }),
    "Camille Exemple",
  );
  const admin = await named(
    accounts,
    await accounts.newUser({ role: "ADMIN" }),
    "Dominique Exemple",
  );
  const [poussines, benjamins] = seedTeams;
  if (!poussines || !benjamins) {
    throw new Error("the seed needs two teams");
  }
  const team = await accounts.newTeam({
    name: poussines.name,
    coachIds: [coach.id, admin.id],
  });
  await accounts.newTeam({ name: benjamins.name, coachIds: [coach.id] });

  // Coaches, 1: the activation screen of a new account, password typed.
  const invited = await accounts.newUser({ role: "COACH", activated: false });
  const newcomer = await browser.newContext({
    ...phoneDevice,
    extraHTTPHeaders: { "x-forwarded-for": "198.18.200.1" },
  });
  const phone = await newcomer.newPage();
  await openLink(phone, await accounts.newLink(invited.id));
  const password = phone.getByLabel("Nouveau mot de passe");
  await password.fill("un-mot-de-passe-exemple");
  await shot(phone, "activate", password);
  await newcomer.close();

  // Coaches, 2: an article's sizes, after adding one to the basket.
  const skirts = seedModel("Jupes dorées");
  const tops = seedModel("Crop top rose froufrou");
  await signIn(page, coach);
  await addToBasket(page, tops.id, "6 ans", 4);
  // The last size is chosen and counted, just before it is added.
  await page.goto(`/portal/catalogue/${skirts.id}`);
  await expect(heading(page, skirts.name)).toBeVisible();
  await page.getByRole("button", { name: "Taille 6 ans", exact: true }).click();
  await page.getByLabel("Quantité").fill("4");
  const add = page.getByRole("button", {
    name: "Ajouter au panier",
    exact: true,
  });
  await shot(page, "catalogue", add);
  await add.click();
  await expect(
    toast(page, "Ajouté au panier : 6 ans × 4.").last(),
  ).toBeVisible();
  await addToBasket(page, skirts.id, "7 ans", 3);

  // Coaches, 3: the basket, team chosen, ready to confirm.
  // The article's page is a focused screen, without the tab bar.
  await page.goto("/portal/basket");
  await expect(heading(page, "Panier")).toBeVisible();
  const teamChoice = main(page).getByRole("radio", {
    name: team.name,
    exact: true,
  });
  // The radio itself is hidden behind its card: choose the card, as a finger
  // does, once the page has hydrated.
  await closeToasts(page);
  await expect(teamChoice).toBeEnabled();
  await main(page)
    .locator("label")
    .filter({ hasText: new RegExp(`^${team.name}$`) })
    .click();
  await expect(teamChoice).toBeChecked();
  const confirm = page.getByRole("button", {
    name: "Confirmer la réservation",
  });
  await shot(page, "basket", confirm);
  await confirm.click();
  await expect(main(page).locator('[data-result="booked"]')).toBeVisible();

  // Coaches, 4: the reservation, with its lines and what can be undone.
  await reservationsLink(page).click();
  const card = main(page)
    .locator("[data-reservation]")
    .filter({ visible: true })
    .first();
  await expect(card).toHaveAttribute("data-status", "RESERVED");
  await shot(page, "my-reservations", card);
  await signOut(page);

  // Admins, 1: a new account's link, masked.
  await signIn(page, admin);
  await page.goto("/portal/manage/accounts/new");
  await page.getByLabel("Nom", { exact: true }).fill("Noa Exemple");
  await page.getByLabel("Adresse e-mail").fill("noa.exemple@example.com");
  await page.getByRole("button", { name: "Créer le compte" }).click();
  const link = page.locator('[data-testid="new-link"]');
  await expect(link).toHaveCount(1);
  await shot(
    page,
    "new-account",
    page.getByRole("heading", { name: "Lien d’activation" }),
    [link],
  );
  await page.getByRole("button", { name: "Terminé" }).click();

  // Admins, 2: the booking window.
  await page.goto("/portal/manage/booking-window");
  await expect(heading(page, "Période de réservation")).toBeVisible();
  await shot(
    page,
    "booking-window",
    page.getByLabel("Fermeture", { exact: true }).filter({ visible: true }),
  );

  // Admins, 3: the handout of the coach's reservation.
  await page.goto("/portal/manage/reservations");
  await page.getByPlaceholder("Coach, équipe ou article").fill(coach.name);
  await page.getByRole("button", { name: "Rechercher" }).click();
  await main(page).getByRole("link", { name: team.name, exact: true }).click();
  await expect(heading(page, team.name)).toBeVisible();
  const checkOut = main(page).getByRole("button", { name: "Marquer sorti" });
  await shot(page, "handout", checkOut);

  // Admins, 4: the return, one piece missing.
  await checkOut.click();
  await dialog(page).getByRole("button", { name: "Marquer sorti" }).click();
  await expect(toast(page, "Réservation marquée sortie.").last()).toBeVisible();
  const returned = main(page)
    .locator("[data-return-line]")
    .first()
    .getByLabel("Quantité rendue");
  await expect(returned).toBeVisible();
  await returned.fill(String(Number(await returned.inputValue()) - 1));
  await shot(page, "return", returned);
});
