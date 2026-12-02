// Teams (« Équipes ») end to end: an admin keeps the list and attaches teams to
// a coach, the basket only offers the coach's own active teams, and a team that
// leaves the list refuses a confirmation without touching stock
// (docs/DECISIONS.md, 034).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  type Accounts,
  expect,
  expectNoSidewaysScroll,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const menu = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Menu principal" })
    .getByRole("link", { name, exact: true });
const teamRow = (page: Page, name: string) =>
  main(page).locator("[data-team]").filter({ hasText: name });

async function openTeams(page: Page) {
  await menu(page, "Équipes").click();
  await expect(heading(page, "Équipes")).toBeVisible();
}

async function createTeam(page: Page, name: string) {
  const form = main(page).locator("form").first();
  await form.getByLabel("Nom de l’équipe").fill(name);
  await form.getByRole("button", { name: "Créer l’équipe" }).click();
  await expect(toast(page, "Équipe créée.").last()).toBeVisible();
  await expect(teamRow(page, name)).toBeVisible();
}

async function closeToasts(page: Page) {
  const toasts = page.locator("[data-slot='toast']");
  for (let count = await toasts.count(); count > 0; ) {
    await toasts.first().locator("[data-slot='toast-close']").click();
    await expect.poll(() => toasts.count()).toBeLessThan(count);
    count = await toasts.count();
  }
}

async function openBookingWindow(accounts: Accounts) {
  const now = Date.now();
  await accounts.client.bookingWindow.upsert({
    where: { id: 1 },
    update: {
      opensAt: new Date(now - 86_400_000),
      closesAt: new Date(now + 86_400_000),
      closedAt: null,
    },
    create: {
      id: 1,
      opensAt: new Date(now - 86_400_000),
      closesAt: new Date(now + 86_400_000),
    },
  });
}

async function createVariant(accounts: Accounts, name: string, label: string) {
  const model = await accounts.client.costumeModel.create({
    data: { name, category: "BOTTOM" },
  });
  const variant = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      label,
      sizeType: "CUSTOM",
      sortOrder: 0,
      totalQty: 5,
      availableQty: 5,
    },
  });
  return { model, variant };
}

async function addToBasket(
  page: Page,
  modelId: string,
  modelName: string,
  label: string,
) {
  await page.goto(`/portal/catalogue/${modelId}`);
  await expect(heading(page, modelName)).toBeVisible();
  const row = main(page).getByRole("listitem").filter({ hasText: label });
  await row.getByLabel("Quantité").fill("1");
  await row.getByRole("button", { name: `Ajouter ${label} au panier` }).click();
  await expect(
    toast(page, `Ajouté au panier : ${label} × 1.`).last(),
  ).toBeVisible();
}

async function openBasket(page: Page) {
  await menu(page, "Panier").click();
  await expect(heading(page, "Panier")).toBeVisible();
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL("/sign-in");
}

test("an admin keeps teams, attaches one to a coach, and the coach books for it", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const first = `Poussines ${token}`;
  const second = `Benjamins ${token}`;
  const renamed = `Poussines étoiles ${token}`;
  const modelName = `Tutus équipes ${token}`;
  const label = `Taille ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  const admin = await accounts.newUser({ role: "ADMIN" });
  await openBookingWindow(accounts);
  const { model } = await createVariant(accounts, modelName, label);

  await signIn(page, admin);
  await openTeams(page);

  // Create, rename, deactivate and reactivate.
  await createTeam(page, first);
  await createTeam(page, second);
  await closeToasts(page);

  await teamRow(page, first).getByLabel("Nom de l’équipe").fill(renamed);
  await teamRow(page, first)
    .getByRole("button", { name: "Enregistrer" })
    .click();
  await expect(toast(page, "Équipe enregistrée.").last()).toBeVisible();
  await expect(teamRow(page, renamed)).toBeVisible();
  await closeToasts(page);

  await teamRow(page, renamed)
    .getByRole("button", { name: "Désactiver" })
    .click();
  await teamRow(page, renamed)
    .getByRole("button", { name: "Confirmer" })
    .click();
  await expect(
    toast(
      page,
      "Équipe désactivée. Elle n’est plus proposée aux coaches ; les réservations déjà faites la gardent.",
    ).last(),
  ).toBeVisible();
  await closeToasts(page);
  await teamRow(page, renamed)
    .getByRole("button", { name: "Réactiver" })
    .click();
  await expect(
    toast(
      page,
      "Équipe réactivée. Les coaches rattachés peuvent de nouveau la choisir.",
    ).last(),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
  await closeToasts(page);

  // Attach the renamed team to the coach, from the account form.
  await page.goto(`/portal/manage/accounts/${coach.id}`);
  await expect(heading(page, coach.name)).toBeVisible();
  await page.getByRole("checkbox", { name: renamed, exact: true }).check();
  // Next.js keeps the teams page hidden: scope the button to this form.
  await page
    .locator("form")
    .filter({ hasText: "Changer l’adresse e-mail ou le rôle" })
    .getByRole("button", { name: "Enregistrer" })
    .click();
  await expect(toast(page, "Compte enregistré.").last()).toBeVisible();
  await closeToasts(page);

  // The coach books for that only team: it is preselected.
  await signOut(page);
  await signIn(page, coach);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);
  const team = await accounts.client.team.findFirstOrThrow({
    where: { name: renamed },
  });
  await expect(page.getByLabel("Équipe", { exact: true })).toHaveValue(team.id);
  await page.getByRole("button", { name: "Confirmer le panier" }).click();
  const result = main(page).locator('[data-result="booked"]');
  await expect(result).toBeVisible();
  await closeToasts(page);
  await signOut(page);

  const reservation = await accounts.client.reservation.findFirstOrThrow({
    where: { coachId: coach.id },
  });
  expect(reservation.teamId).toBe(team.id);
  expect(reservation.teamName).toBe(renamed);

  // Renaming the team later does not rewrite the reservation's history.
  await signIn(page, admin);
  await openTeams(page);
  await teamRow(page, renamed)
    .getByLabel("Nom de l’équipe")
    .fill(`Renommée ${token}`);
  await teamRow(page, renamed)
    .getByRole("button", { name: "Enregistrer" })
    .click();
  await expect(toast(page, "Équipe enregistrée.").last()).toBeVisible();
  expect(
    (
      await accounts.client.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
      })
    ).teamName,
  ).toBe(renamed);
});

test("a coach with no team is told to ask an admin and cannot confirm", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Robes sans équipe ${token}`;
  const label = `Unique ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  await openBookingWindow(accounts);
  const { model } = await createVariant(accounts, modelName, label);

  await signIn(page, coach);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);

  await expect(
    main(page).getByText(
      "Aucune équipe ne vous est attribuée. Demandez à un gestionnaire de vous rattacher à une équipe.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirmer le panier" }),
  ).toBeDisabled();
  expect(
    await accounts.client.reservation.count({ where: { coachId: coach.id } }),
  ).toBe(0);
});

test("a team deactivated while the basket holds it refuses the confirmation", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const teamName = `Poussines parties ${token}`;
  const modelName = `Jupes parties ${token}`;
  const label = `Taille ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  const team = await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model, variant } = await createVariant(accounts, modelName, label);

  await signIn(page, coach);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);
  await expect(page.getByLabel("Équipe", { exact: true })).toHaveValue(team.id);
  await closeToasts(page);

  // The admin deactivates it after the basket was loaded.
  await accounts.client.team.update({
    where: { id: team.id },
    data: { deactivatedAt: new Date() },
  });
  await page.getByRole("button", { name: "Confirmer le panier" }).click();

  const message =
    "Cette équipe n’est plus disponible. Choisissez une autre équipe.";
  await expect(toast(page, message).last()).toBeVisible();
  await expect(page.getByLabel("Équipe", { exact: true })).toHaveValue("");
  expect(
    await accounts.client.reservation.count({ where: { coachId: coach.id } }),
  ).toBe(0);
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: variant.id },
      })
    ).availableQty,
  ).toBe(5);
});
