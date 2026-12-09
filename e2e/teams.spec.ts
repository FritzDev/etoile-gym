// Teams (« Équipes ») end to end: an admin keeps the list, links coaches from
// the team's own screen, the basket only offers the coach's own active teams,
// and a team that leaves the list refuses a confirmation without touching stock
// (docs/DECISIONS.md, 034 and 047).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  type Accounts,
  addCostumeToBasket,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  openManage,
  reservationsLink,
  signIn,
  signOut,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const teamRow = (page: Page, name: string) =>
  main(page)
    .locator("[data-team]")
    .filter({ hasText: name })
    .filter({ visible: true });
const teamMenu = (page: Page, name: string) =>
  teamRow(page, name).getByRole("button", {
    name: `Actions pour l’équipe ${name}`,
  });
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");

// The list reads one page at a time, so a test finds its team by searching for
// it, as an admin would.
async function findTeam(page: Page, name: string) {
  await main(page)
    .getByPlaceholder("Nom de l’équipe")
    .filter({ visible: true })
    .fill(name);
  await main(page)
    .getByRole("button", { name: "Rechercher" })
    .filter({ visible: true })
    .click();
  // The list is a client navigation: the fresh render has arrived once the
  // found row is on screen and the add form's field, which the caller types
  // into next, is live and empty. Waiting on the network proves neither (L13).
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe(name);
  const found = teamRow(page, name);
  await expect(found).toBeVisible();
  const field = addTeamForm(page).getByPlaceholder("Nouvelle équipe");
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue("");
  return found;
}

// Next.js keeps the pages left behind in the document, hidden: only the link
// of the Gestion page now on screen may be clicked.
const manageLink = (page: Page, name: string) =>
  main(page)
    .getByRole("link", { name: new RegExp(`^${name}`) })
    .filter({ visible: true });

async function openTeams(page: Page) {
  await openManage(page);
  await expect(heading(page, "Gestion")).toBeVisible();
  await manageLink(page, "Équipes").click();
  await expect(heading(page, "Équipes")).toBeVisible();
}

// The add form sits above the list, on the board's own row.
function addTeamForm(page: Page) {
  return main(page)
    .locator("form")
    .filter({ visible: true })
    .filter({ has: page.getByPlaceholder("Nouvelle équipe") });
}

async function createTeam(page: Page, name: string) {
  const form = addTeamForm(page);
  const field = form.getByPlaceholder("Nouvelle équipe");
  await field.fill(name);
  await form.getByRole("button", { name: "Ajouter l’équipe" }).click();
  // The action refreshes the screen: wait for the fresh form, not for a toast
  // that a previous creation may already have left in the stack.
  await expect(
    addTeamForm(page).getByPlaceholder("Nouvelle équipe"),
  ).toHaveValue("");
  await expect(toast(page, "Équipe créée.").last()).toBeVisible();
  await findTeam(page, name);
}

async function renameTeam(page: Page, from: string, to: string) {
  await findTeam(page, from);
  await teamMenu(page, from).click();
  await page.getByRole("menuitem", { name: "Modifier" }).click();
  const form = dialog(page);
  await form.getByLabel("Nom de l’équipe").fill(to);
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(toast(page, "Équipe enregistrée.").last()).toBeVisible();
  await findTeam(page, to);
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

async function createVariant(
  accounts: Accounts,
  name: string,
  sizeValue: string,
) {
  const model = await accounts.client.costumeModel.create({
    data: { name, category: "BOTTOM" },
  });
  const variant = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      sizeValue,
      sizeType: "AGE",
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
  await addCostumeToBasket(page, label);
  await expect(
    toast(page, `Ajouté au panier : ${label} × 1.`).last(),
  ).toBeVisible();
}

async function openBasket(page: Page) {
  await page.getByRole("link", { name: "Voir le panier" }).click();
  await expect(heading(page, "Panier")).toBeVisible();
}

test("an admin keeps teams, links a coach, and the coach books for it", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const first = `Poussines ${token}`;
  const second = `Benjamins ${token}`;
  const renamed = `Poussines étoiles ${token}`;
  const modelName = `Tutus équipes ${token}`;
  const label = "7 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  const admin = await accounts.newUser({ role: "ADMIN" });
  await openBookingWindow(accounts);
  const { model } = await createVariant(accounts, modelName, "7");

  await signIn(page, admin);
  await openTeams(page);

  // Create, rename, deactivate and reactivate.
  await createTeam(page, first);
  await createTeam(page, second);
  await closeToasts(page);

  // The actions open from the keyboard too; each run also taps them.
  await teamMenu(page, second).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Modifier" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: "Modifier" })).toBeHidden();

  await renameTeam(page, first, renamed);
  await closeToasts(page);

  await teamMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await dialog(page)
    .getByRole("button", { name: "Désactiver l’équipe" })
    .click();
  await expect(
    toast(
      page,
      "Équipe désactivée. Elle n’est plus proposée dans le panier ; les réservations déjà faites la gardent.",
    ).last(),
  ).toBeVisible();
  // The list shows the active teams by default: the deactivated row leaves it,
  // and is read only when the status filter asks for it.
  await expect(teamRow(page, renamed)).toHaveCount(0);
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("deactivated");
  await expect(await findTeam(page, renamed)).toContainText("Désactivée");
  await closeToasts(page);
  await teamMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Réactiver" }).click();
  await expect(
    toast(
      page,
      "Équipe réactivée. Les comptes rattachés peuvent de nouveau la choisir.",
    ).last(),
  ).toBeVisible();
  // Reactivating keeps the filter: the row leaves the deactivated list.
  await expect(teamRow(page, renamed)).toHaveCount(0);
  await expect(
    main(page).getByLabel("Statut").filter({ visible: true }),
  ).toHaveValue("deactivated");
  await expectNoSidewaysScroll(page);
  await closeToasts(page);
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("");

  // Link the renamed team to the coach, from the team's own screen.
  await (await findTeam(page, renamed))
    .getByRole("link", { name: renamed })
    .click();
  await expect(heading(page, renamed)).toBeVisible();
  const search = page.getByRole("combobox", { name: "Rattacher un compte" });
  await search.click();
  await search.fill(coach.email);
  await page
    .getByRole("option")
    .filter({ hasText: coach.email })
    .filter({ visible: true })
    .click();
  await expect(toast(page, "Compte rattaché à l’équipe.").last()).toBeVisible();
  const linked = main(page).locator(`[data-team-account="${coach.id}"]`);
  await expect(linked).toBeVisible();
  await expect(linked).toContainText(coach.email);
  await expectNoSidewaysScroll(page);
  await closeToasts(page);

  // The coach books for that only team: it is preselected.
  await signOut(page);
  await signIn(page, coach);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);
  const team = await accounts.client.team.findFirstOrThrow({
    where: { name: renamed },
  });
  await expect(
    main(page).getByRole("radio", { name: renamed, exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();
  const result = main(page).locator('[data-result="booked"]');
  await expect(result).toBeVisible();
  await closeToasts(page);
  await signOut(page);

  const reservation = await accounts.client.reservation.findFirstOrThrow({
    where: { coachId: coach.id },
  });
  expect(reservation.teamId).toBe(team.id);
  expect(reservation.teamName).toBe(renamed);

  // Unlinking the coach changes no reservation, and renaming the team later
  // does not rewrite its history either.
  await signIn(page, admin);
  await openTeams(page);
  await (await findTeam(page, renamed))
    .getByRole("link", { name: renamed })
    .click();
  await expect(heading(page, renamed)).toBeVisible();
  await main(page)
    .locator(`[data-team-account="${coach.id}"]`)
    .getByRole("button", { name: `Retirer ${coach.name} de l’équipe` })
    .click();
  await dialog(page).getByRole("button", { name: "Retirer le compte" }).click();
  await expect(
    toast(
      page,
      "Compte retiré de l’équipe. Les réservations déjà faites restent inchangées.",
    ).last(),
  ).toBeVisible();
  await expect(
    main(page).locator(`[data-team-account="${coach.id}"]`),
  ).toHaveCount(0);
  expect(
    await accounts.client.team.findUniqueOrThrow({
      where: { id: team.id },
      select: { coaches: { select: { id: true } } },
    }),
  ).toEqual({ coaches: [] });
  expect(
    await accounts.client.reservation.findUniqueOrThrow({
      where: { id: reservation.id },
      select: { teamId: true, teamName: true },
    }),
  ).toEqual({ teamId: team.id, teamName: renamed });
  await closeToasts(page);

  await openTeams(page);
  await renameTeam(page, renamed, `Renommée ${token}`);
  expect(
    (
      await accounts.client.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
      })
    ).teamName,
  ).toBe(renamed);
});

test("an admin linked to a team books for it like a coach", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const teamName = `Gestionnaires ${token}`;
  const modelName = `Tutus gestionnaires ${token}`;
  const label = "7 ans";
  const admin = await accounts.newUser({ role: "ADMIN" });
  const team = await accounts.newTeam({
    name: teamName,
    coachIds: [admin.id],
  });
  await openBookingWindow(accounts);
  const { model } = await createVariant(accounts, modelName, "7");

  await signIn(page, admin);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);
  await expect(
    main(page).getByRole("radio", { name: teamName, exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();
  await expect(main(page).locator('[data-result="booked"]')).toBeVisible();
  await closeToasts(page);

  // The reservation shows the team and belongs to the signed-in admin.
  const reservation = await accounts.client.reservation.findFirstOrThrow({
    where: { coachId: admin.id },
  });
  expect(reservation.teamId).toBe(team.id);
  expect(reservation.teamName).toBe(teamName);
  await reservationsLink(page).click();
  await expect(heading(page, "Mes réservations")).toBeVisible();
  await expect(
    main(page).locator("[data-reservation]").filter({ hasText: teamName }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("the team's search offers every active account who is not linked, even one waiting for activation", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const linked = await accounts.newUser();
  const deactivated = await accounts.newUser();
  const free = await accounts.newUser();
  const waiting = await accounts.newUser({ activated: false });
  const freeName = `Noa Exemple ${token}`;
  await accounts.client.user.update({
    where: { id: free.id },
    data: { name: freeName },
  });
  const team = await accounts.newTeam({
    name: `Poussines recherche ${token}`,
    coachIds: [linked.id],
  });
  await accounts.client.user.update({
    where: { id: deactivated.id },
    data: { deactivatedAt: new Date() },
  });
  const admin = await accounts.newUser({ role: "ADMIN" });

  await signIn(page, admin);
  await page.goto(`/portal/manage/teams/${team.id}`);
  await expect(heading(page, team.name)).toBeVisible();
  const search = page.getByRole("combobox", { name: "Rattacher un compte" });

  await search.click();
  await search.fill(linked.email);
  await expect(page.getByRole("option")).toHaveCount(0);
  await search.fill(deactivated.email);
  await expect(page.getByRole("option")).toHaveCount(0);
  await search.fill(`unknown-${token}@example.com`);
  await expect(page.getByRole("option")).toHaveCount(0);

  await search.fill(waiting.email);
  await expect(
    page.getByRole("option").filter({ hasText: waiting.email }),
  ).toBeVisible();
  await search.fill(free.email);
  await expect(
    page.getByRole("option").filter({ hasText: free.email }),
  ).toBeVisible();
  await search.fill(freeName);
  await expect(
    page.getByRole("option").filter({ hasText: freeName }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("a coach with no team is told to ask an admin and cannot confirm", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Robes sans équipe ${token}`;
  const label = "7 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  await openBookingWindow(accounts);
  const { model } = await createVariant(accounts, modelName, "7");

  await signIn(page, coach);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);

  await expect(
    main(page).getByText("Aucune équipe ne vous est attribuée", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    main(page).getByText(
      "Demandez à un gestionnaire de vous rattacher à une équipe pour pouvoir réserver.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Confirmer la réservation" }),
  ).toHaveCount(0);
  expect(
    await accounts.client.reservation.count({ where: { coachId: coach.id } }),
  ).toBe(0);
});

test("an admin with no team is told to link one and cannot confirm", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Robes gestionnaire sans équipe ${token}`;
  const label = "7 ans";
  const admin = await accounts.newUser({ role: "ADMIN" });
  await openBookingWindow(accounts);
  const { model } = await createVariant(accounts, modelName, "7");

  await signIn(page, admin);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);

  await expect(
    main(page).getByText("Aucune équipe ne vous est attribuée", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    main(page).getByText(
      "Demandez à un gestionnaire de vous rattacher à une équipe pour pouvoir réserver.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Confirmer la réservation" }),
  ).toHaveCount(0);
  expect(
    await accounts.client.reservation.count({ where: { coachId: admin.id } }),
  ).toBe(0);
});

test("a team deactivated while the basket holds it refuses the confirmation", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const teamName = `Poussines parties ${token}`;
  const modelName = `Jupes parties ${token}`;
  const label = "7 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  const team = await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model, variant } = await createVariant(accounts, modelName, "7");

  await signIn(page, coach);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);
  await expect(
    main(page).getByRole("radio", { name: teamName, exact: true }),
  ).toBeChecked();
  await closeToasts(page);

  // The admin deactivates it after the basket was loaded.
  await accounts.client.team.update({
    where: { id: team.id },
    data: { deactivatedAt: new Date() },
  });
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();

  const message =
    "Cette équipe n’est plus disponible. Choisissez une autre équipe.";
  await expect(toast(page, message).last()).toBeVisible();
  await expect(
    main(page).getByRole("radio", { name: teamName, exact: true }),
  ).not.toBeChecked();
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

test("a team's coach search keeps the teams list it came from", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const names = Array.from(
    { length: 25 },
    (_, index) =>
      `Pagination équipe ${String(index + 1).padStart(2, "0")} ${token}`,
  );
  for (const name of names) {
    await accounts.newTeam({ name });
  }
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));

  // Two pages of teams, then the last team's own screen.
  await page.goto(`/portal/manage/teams?q=${token}`);
  await expect(heading(page, "Équipes")).toBeVisible();
  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  const last = names[names.length - 1];
  await teamRow(page, last).getByRole("link", { name: last }).click();
  await expect(heading(page, last)).toBeVisible();

  // Searching the team's coaches must not drop the list it came from.
  await page.locator("input[name='q']").filter({ visible: true }).fill("a");
  await main(page).getByRole("button", { name: "Rechercher" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("a");

  // The trail also links « Équipes »: the back link names itself as a return.
  await main(page).getByRole("link", { name: "Retour aux équipes" }).click();
  await expect(heading(page, "Équipes")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("q")).toBe(token);
  expect(new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(
    main(page).locator("[data-team]").filter({ visible: true }),
  ).toHaveCount(25);
});

test("a team's reservations are read newest first, by pages, and open the reservation", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const coach = await accounts.newUser();
  const team = await accounts.newTeam({
    name: `Poussines réservations ${token}`,
    coachIds: [coach.id],
  });
  const model = await accounts.client.costumeModel.create({
    data: { name: `Tutus équipe ${token}`, category: "BOTTOM" },
  });
  const variant = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 30,
      availableQty: 30,
    },
  });
  const admin = await accounts.newUser({ role: "ADMIN" });
  const base = Date.parse("2026-05-01T10:00:00Z");
  const reservations = [];
  for (let index = 0; index < 22; index += 1) {
    reservations.push(
      await accounts.client.reservation.create({
        data: {
          coachId: coach.id,
          teamId: team.id,
          teamName: team.name,
          submissionId: randomUUID(),
          confirmationResult: {},
          createdAt: new Date(base + index * 60_000),
          lines: { create: [{ variantId: variant.id, quantity: 1 }] },
        },
      }),
    );
  }
  const newest = reservations[reservations.length - 1];

  await signIn(page, admin);
  await page.goto(`/portal/manage/teams/${team.id}`);
  await expect(heading(page, team.name)).toBeVisible();
  const rows = main(page)
    .locator("[data-team-reservation]")
    .filter({ visible: true });
  await expect(rows).toHaveCount(20);
  await expect(rows.first()).toHaveAttribute(
    "data-team-reservation",
    newest.id,
  );

  // The second page restores both lists: the accounts stay on their page and
  // the reservations keep their own count in `pr` (docs/DECISIONS.md, 044).
  // Scrolling to the end is what loads the next page: a click on « Voir plus »
  // would race the skeleton that the load itself puts over the link (L42).
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => new URL(page.url()).searchParams.get("pr")).toBe("2");
  await expect(rows).toHaveCount(22);

  // Searching the team's accounts keeps the reservations where they are.
  const accountSearch = main(page).getByLabel("Rechercher un compte");
  await accountSearch.fill(coach.email);
  await main(page).getByRole("button", { name: "Rechercher" }).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("q"))
    .toBe(coach.email);
  await expect.poll(() => new URL(page.url()).searchParams.get("pr")).toBe("2");
  await expect(rows).toHaveCount(22);

  await rows.first().click();
  await expect(page).toHaveURL(
    new RegExp(`/portal/manage/reservations/${newest.id}$`),
  );
  await expect(heading(page, team.name)).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("a filter typed right after a creation keeps its text", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Filtre équipe ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openTeams(page);

  // Creating a team and typing in the filter at once: a smoke check that the
  // typed term and the new row survive the save, not a test of the
  // close-in-transition gap, which is one React frame too short to step into.
  await addTeamForm(page).getByPlaceholder("Nouvelle équipe").fill(name);
  await addTeamForm(page)
    .getByRole("button", { name: "Ajouter l’équipe" })
    .click();
  await expect(toast(page, "Équipe créée.").last()).toBeVisible();

  const filter = main(page)
    .getByPlaceholder("Nom de l’équipe")
    .filter({ visible: true });
  await filter.fill(token);
  await filter.press("Enter");
  await expect(filter).toHaveValue(token);
  await expect(teamRow(page, name)).toBeVisible();
});

test("an admin renames, deactivates and reactivates a team from its own screen", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Poussines détail ${token}`;
  const renamed = `Poussines détaillées ${token}`;
  const taken = `Benjamins détail ${token}`;
  const coach = await accounts.newUser();
  const gone = await accounts.newUser();
  const admin = await accounts.newUser({ role: "ADMIN" });
  const team = await accounts.newTeam({ name, coachIds: [coach.id, gone.id] });
  // A deactivated account stays linked, marked as such, so the header counts
  // it beside the row the section shows (docs/DECISIONS.md, 047).
  await accounts.client.user.update({
    where: { id: gone.id },
    data: { deactivatedAt: new Date() },
  });
  await accounts.newTeam({ name: taken });
  const { variant } = await createVariant(
    accounts,
    `Tutus détail ${token}`,
    "7",
  );
  await accounts.client.reservation.create({
    data: {
      coachId: coach.id,
      teamId: team.id,
      teamName: name,
      submissionId: randomUUID(),
      confirmationResult: {},
      lines: { create: [{ variantId: variant.id, quantity: 1 }] },
    },
  });

  await signIn(page, admin);
  await openTeams(page);

  // The teams list counts only the accounts that can still book, so its card
  // says one (docs/DECISIONS.md, 047); the team screen names the deactivated
  // link explicitly, so the two numbers one click apart cannot mislead.
  const card = await findTeam(page, name);
  await expect(
    card.getByText("1 compte rattaché.", { exact: true }),
  ).toBeVisible();
  await card.getByRole("link", { name }).click();
  await expect(heading(page, name)).toBeVisible();

  // The header names the team's state and counts what the two sections list.
  await expect(main(page).getByText("Active", { exact: true })).toBeVisible();
  await expect(
    main(page).getByText("2 comptes dont 1 désactivé · 1 réservation", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("heading", { name: "Comptes rattachés" }),
  ).toBeVisible();
  await expect(main(page).locator("[data-team-account]")).toHaveCount(2);
  await expect(
    main(page).locator(`[data-team-account="${gone.id}"]`),
  ).toContainText("Compte désactivé");
  await expect(
    main(page).getByRole("heading", { name: "Réservations de l’équipe" }),
  ).toBeVisible();
  await expect(main(page).locator("[data-team-reservation]")).toHaveCount(1);

  // Renaming from the header refuses another team's name, then saves.
  await main(page).getByRole("button", { name: "Renommer" }).click();
  const nameField = main(page).getByLabel("Nom de l’équipe");
  await nameField.fill(taken);
  await main(page).getByRole("button", { name: "Enregistrer" }).click();
  await expect(
    main(page)
      .getByText("Une équipe porte déjà ce nom.", { exact: true })
      .first(),
  ).toBeVisible();
  await nameField.fill(renamed);
  await main(page).getByRole("button", { name: "Enregistrer" }).click();
  await expect(toast(page, "Équipe enregistrée.").last()).toBeVisible();
  await expect(heading(page, renamed)).toBeVisible();
  await closeToasts(page);

  // Deactivating from the header says so and puts the attach form away.
  await main(page).getByRole("button", { name: "Désactiver" }).click();
  await expect(dialog(page)).toBeVisible();
  await dialog(page)
    .getByRole("button", { name: "Désactiver l’équipe" })
    .click();
  await expect(
    toast(
      page,
      "Équipe désactivée. Elle n’est plus proposée dans le panier ; les réservations déjà faites la gardent.",
    ).last(),
  ).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  await expect(
    main(page).getByText("Désactivée", { exact: true }),
  ).toBeVisible();
  await expect(
    main(page).getByText(
      "Cette équipe est désactivée. Réactivez-la pour rattacher un compte.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Rattacher un compte" }),
  ).toHaveCount(0);
  await expect(
    main(page).getByText("2 comptes dont 1 désactivé · 1 réservation", {
      exact: true,
    }),
  ).toBeVisible();
  await closeToasts(page);

  // Reactivating from the header brings the attach form back.
  await main(page).getByRole("button", { name: "Réactiver l’équipe" }).click();
  await expect(
    toast(
      page,
      "Équipe réactivée. Les comptes rattachés peuvent de nouveau la choisir.",
    ).last(),
  ).toBeVisible();
  await expect(main(page).getByText("Active", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Rattacher un compte" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("a name typed in the add form survives an action on a card", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Poussines brouillon ${token}`;
  const typed = `Brouillon ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await accounts.newTeam({ name });
  await signIn(page, admin);
  await openTeams(page);
  await findTeam(page, name);

  const field = addTeamForm(page).getByPlaceholder("Nouvelle équipe");
  await field.fill(typed);

  // Deactivating the card refreshes the screen: the add form keeps its text,
  // which it used to lose with the list it was mounted in.
  await teamMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await dialog(page)
    .getByRole("button", { name: "Désactiver l’équipe" })
    .click();
  await expect(
    toast(
      page,
      "Équipe désactivée. Elle n’est plus proposée dans le panier ; les réservations déjà faites la gardent.",
    ).last(),
  ).toBeVisible();
  await expect(field).toHaveValue(typed);
});
