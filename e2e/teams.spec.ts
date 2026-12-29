// Teams (« Équipes ») end to end: an admin keeps the list, links coaches from
// the team's own screen, the basket only offers the coach's own active teams,
// and a team that leaves the list refuses a confirmation without touching stock
// (docs/DECISIONS.md, 034 and 047).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import {
  type Accounts,
  addArticleToBasket,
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
const addTeamLink = (page: Page) =>
  main(page).getByRole("link", { name: "Ajouter une équipe" }).filter({
    visible: true,
  });

// The list reads one page at a time, so a test finds its team by searching for
// it, as an admin would. A search sent while a freshly loaded screen hydrates
// can be dropped: the address must take the term before the row is looked for
// (docs/lessons-learned.md, L13 and L52).
async function findTeam(page: Page, name: string) {
  const found = teamRow(page, name);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const field = main(page)
      .getByPlaceholder("Nom de l’équipe")
      .filter({ visible: true });
    await field.fill(name);
    await field.press("Enter");
    try {
      await expect
        .poll(() => new URL(page.url()).searchParams.get("q"), {
          timeout: 2_000,
        })
        .toBe(name);
    } catch (error) {
      if (attempt === 1) {
        throw error;
      }
      continue;
    }
    await expect(found).toBeVisible({ timeout: 15_000 });
    // The search's transition is over when its field accepts input again: a
    // row clicked during it can lose its navigation. Waiting on the row alone
    // is not enough (docs/lessons-learned.md, L38).
    await expect(
      main(page).getByPlaceholder("Nom de l’équipe").filter({ visible: true }),
    ).toBeEnabled();
    return found;
  }
  throw new Error("the team search never took the term");
}

type TeamState = "active" | "deactivated" | "all";

const stateLabels = {
  active: "Actives",
  deactivated: "Désactivées",
  all: "Toutes",
} as const;

function phoneChoice(page: Page, name: string) {
  return main(page)
    .getByRole("group", { name: "Statut" })
    .getByRole("link", { name, exact: true })
    .filter({ visible: true });
}

// The state filter is a select on a computer and a row of choices on a phone,
// as on Accounts. The filters stream with the list: wait for the layout's own
// controls before asking which one it drew.
async function waitForTeamFilters(page: Page) {
  await expect
    .poll(async () => {
      const select = main(page).getByLabel("Statut").filter({ visible: true });
      if ((await select.count()) > 0) {
        return true;
      }
      return (
        (await main(page).getByRole("group", { name: "Statut" }).count()) > 0
      );
    })
    .toBe(true);
}

async function setTeamState(page: Page, state: TeamState) {
  await waitForTeamFilters(page);
  const select = main(page).getByLabel("Statut").filter({ visible: true });
  if ((await select.count()) > 0) {
    await select.selectOption(state === "active" ? "" : state);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("state"))
      .toBe(state === "active" ? null : state);
    return;
  }
  await phoneChoice(page, stateLabels[state]).click();
  // The same choice is a hidden field of the search form: wait for the page
  // that carries it, or the next search would submit the previous state.
  await expectTeamState(page, state);
}

async function expectTeamState(page: Page, state: TeamState) {
  const select = main(page).getByLabel("Statut").filter({ visible: true });
  if ((await select.count()) > 0) {
    await expect(select).toHaveValue(state === "active" ? "" : state);
    return;
  }
  await expect(phoneChoice(page, stateLabels[state])).toHaveAttribute(
    "aria-current",
    "page",
  );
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

async function openTeam(page: Page, name: string) {
  const row = await findTeam(page, name);
  await row.getByRole("link", { name }).click();
  await expect(heading(page, name)).toBeVisible();
}

// Adding a team has its own page, as accounts and articles do; creating it
// opens the team's own screen (docs/DECISIONS.md, 063).
async function createTeam(page: Page, name: string) {
  await addTeamLink(page).click();
  await expect(heading(page, "Ajouter une équipe")).toBeVisible();
  await main(page)
    .getByLabel("Nom de l’équipe", { exact: true })
    .filter({ visible: true })
    .fill(name);
  await main(page)
    .getByRole("button", { name: "Créer l’équipe" })
    .filter({ visible: true })
    .click();
  await expect(heading(page, name)).toBeVisible();
  await expect(toast(page, "Équipe créée.").last()).toBeVisible();
  // The toast covers the phone's floating add button on the list it leaves for.
  await closeToasts(page);
  // Back to the list, where the caller continues.
  await main(page)
    .getByRole("link", { name: "Retour aux équipes" })
    .filter({ visible: true })
    .click();
  await expect(heading(page, "Équipes")).toBeVisible();
  await findTeam(page, name);
}

async function renameTeam(page: Page, from: string, to: string) {
  await openTeam(page, from);
  await main(page).getByRole("button", { name: "Renommer" }).click();
  await main(page)
    .getByLabel("Nom de l’équipe", { exact: true })
    .filter({ visible: true })
    .fill(to);
  await main(page).getByRole("button", { name: "Enregistrer" }).click();
  await expect(heading(page, to)).toBeVisible();
  await expect(toast(page, "Équipe enregistrée.").last()).toBeVisible();
  await main(page)
    .getByRole("link", { name: "Retour aux équipes" })
    .filter({ visible: true })
    .click();
  await expect(heading(page, "Équipes")).toBeVisible();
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
  const model = await accounts.client.articleModel.create({
    data: { name, categoryId: startingCategoryIds.BOTTOM },
  });
  const variant = await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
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
  await addArticleToBasket(page, label);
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

  // An active team has no row menu: renaming and deactivating live on its own
  // screen.
  await expect(teamRow(page, second).getByRole("button")).toHaveCount(0);

  await renameTeam(page, first, renamed);
  await closeToasts(page);

  await openTeam(page, renamed);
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
  await main(page)
    .getByRole("link", { name: "Retour aux équipes" })
    .filter({ visible: true })
    .click();
  await expect(heading(page, "Équipes")).toBeVisible();

  // The list shows the active teams by default: the deactivated row leaves it,
  // and is read only when the status filter asks for it.
  await expect(teamRow(page, renamed)).toHaveCount(0);
  await setTeamState(page, "deactivated");
  await expect(await findTeam(page, renamed)).toContainText("Désactivée");
  await closeToasts(page);

  // Only a deactivated row has a menu, and it opens from the keyboard too.
  await teamMenu(page, renamed).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Réactiver" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: "Réactiver" })).toBeHidden();

  await teamMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Réactiver" }).click();
  await expect(
    toast(
      page,
      "Équipe réactivée. Les coachs rattachés peuvent de nouveau la choisir.",
    ).last(),
  ).toBeVisible();
  // Reactivating keeps the filter: the row leaves the deactivated list.
  await expect(teamRow(page, renamed)).toHaveCount(0);
  await expectTeamState(page, "deactivated");
  await expectNoSidewaysScroll(page);
  await closeToasts(page);
  await setTeamState(page, "active");

  // Link the renamed team to the coach, from the team's own screen.
  await openTeam(page, renamed);
  const search = page.getByRole("combobox", { name: "Rattacher un coach" });
  await search.click();
  await search.fill(coach.email);
  await page
    .getByRole("option")
    .filter({ hasText: coach.email })
    .filter({ visible: true })
    .click();
  await expect(toast(page, "Coach rattaché à l’équipe.").last()).toBeVisible();
  const linked = main(page).locator(`[data-team-account="${coach.id}"]`);
  await expect(linked).toBeVisible();
  await expect(linked).toContainText(coach.email);
  await expectNoSidewaysScroll(page);
  await closeToasts(page);

  // The coach books for that only team: no team is chosen by default.
  await signOut(page);
  await signIn(page, coach);
  await addToBasket(page, model.id, modelName, label);
  await openBasket(page);
  const team = await accounts.client.team.findFirstOrThrow({
    where: { name: renamed },
  });
  const teamRadio = main(page).getByRole("radio", {
    name: renamed,
    exact: true,
  });
  await expect(teamRadio).not.toBeChecked();
  await teamRadio.locator("xpath=ancestor::label[1]").click();
  await expect(teamRadio).toBeChecked();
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
  await dialog(page).getByRole("button", { name: "Retirer le coach" }).click();
  await expect(
    toast(
      page,
      "Coach retiré de l’équipe. Les réservations déjà faites restent inchangées.",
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
  const teamRadio = main(page).getByRole("radio", {
    name: teamName,
    exact: true,
  });
  await teamRadio.locator("xpath=ancestor::label[1]").click();
  await expect(teamRadio).toBeChecked();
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

  // An admin attached to a team is one of its coaches in the screen's wording
  // (docs/DECISIONS.md, 049 and 064).
  await page.goto(`/portal/manage/teams/${team.id}`);
  await expect(heading(page, teamName)).toBeVisible();
  await expect(
    main(page).getByText("1 coach · 1 réservation", { exact: true }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("heading", { name: "Coachs rattachés" }),
  ).toBeVisible();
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
  const search = page.getByRole("combobox", { name: "Rattacher un coach" });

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
  const teamRadio = main(page).getByRole("radio", {
    name: teamName,
    exact: true,
  });
  await teamRadio.locator("xpath=ancestor::label[1]").click();
  await expect(teamRadio).toBeChecked();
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
  await expect(teamRadio).not.toBeChecked();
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

test("a team screen's back link keeps the teams list it came from", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const coach = await accounts.newUser();
  const names = Array.from(
    { length: 25 },
    (_, index) =>
      `Pagination équipe ${String(index + 1).padStart(2, "0")} ${token}`,
  );
  const last = names[names.length - 1];
  for (const name of names.slice(0, -1)) {
    await accounts.newTeam({ name });
  }
  const team = await accounts.newTeam({ name: last, coachIds: [coach.id] });
  // The last team gets a second page of reservations: loading it writes the
  // team screen's address, which must keep the list it came from.
  const model = await accounts.client.articleModel.create({
    data: {
      name: `Tutus équipe ${token}`,
      categoryId: startingCategoryIds.BOTTOM,
    },
  });
  const variant = await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 21,
      availableQty: 21,
    },
  });
  for (let index = 0; index < 21; index += 1) {
    await accounts.client.reservation.create({
      data: {
        coachId: coach.id,
        teamId: team.id,
        teamName: team.name,
        submissionId: randomUUID(),
        confirmationResult: {},
        createdAt: new Date(
          Date.parse("2026-05-01T10:00:00Z") + index * 60_000,
        ),
        lines: { create: [{ variantId: variant.id, quantity: 1 }] },
      },
    });
  }
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));

  // Two pages of teams, then the last team's own screen.
  await page.goto(`/portal/manage/teams?q=${token}`);
  await expect(heading(page, "Équipes")).toBeVisible();
  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  const from = `${new URL(page.url()).pathname}${new URL(page.url()).search}`;
  await teamRow(page, last).getByRole("link", { name: last }).click();
  await expect(heading(page, last)).toBeVisible();

  // The team screen has no search of its coaches, so the address keeps only
  // the list it came from (docs/DECISIONS.md, 064).
  await expect(main(page).getByRole("searchbox")).toHaveCount(0);
  await expect(new URL(page.url()).searchParams.get("from")).toBe(from);

  // A further page of the team's reservations writes the address: the list it
  // came from is still there, so « Retour aux équipes » restores its filters
  // and loaded pages (docs/DECISIONS.md, 044 and 064). Scrolling is what loads
  // the next page, as L42 records.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => new URL(page.url()).searchParams.get("pr")).toBe("2");
  await expect(new URL(page.url()).searchParams.get("from")).toBe(from);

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
  const model = await accounts.client.articleModel.create({
    data: {
      name: `Tutus équipe ${token}`,
      categoryId: startingCategoryIds.BOTTOM,
    },
  });
  const variant = await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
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

  // The second page restores both lists: the coaches stay on their page and
  // the reservations keep their own count in `pr` (docs/DECISIONS.md, 044).
  // Scrolling to the end is what loads the next page: a click on « Voir plus »
  // would race the skeleton that the load itself puts over the link (L42).
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => new URL(page.url()).searchParams.get("pr")).toBe("2");
  await expect(rows).toHaveCount(22);

  await rows.first().click();
  await expect(page).toHaveURL(
    new RegExp(`/portal/manage/reservations/${newest.id}$`),
  );
  await expect(heading(page, team.name)).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("an admin adds a team from its own page and lands on it", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Minimes nouvelle ${token}`;
  const taken = `Poussines nouvelle ${token}`;
  await accounts.newTeam({ name: taken });
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openTeams(page);

  await addTeamLink(page).click();
  await expect(heading(page, "Ajouter une équipe")).toBeVisible();
  const field = main(page)
    .getByLabel("Nom de l’équipe", { exact: true })
    .filter({ visible: true });
  const submit = main(page)
    .getByRole("button", { name: "Créer l’équipe" })
    .filter({ visible: true });

  // A name another team already has is refused here, not left to the action.
  await field.fill(taken);
  await submit.click();
  await expect(
    main(page)
      .getByText("Une équipe porte déjà ce nom.", { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await closeToasts(page);

  await field.fill(name);
  await submit.click();
  await expect(heading(page, name)).toBeVisible();
  await expect(toast(page, "Équipe créée.").last()).toBeVisible();
  // The toast covers the phone's floating add button on the list it leaves for.
  await closeToasts(page);
  // Creating opens the new team, not the list.
  const team = await accounts.client.team.findFirstOrThrow({
    where: { name },
  });
  expect(new URL(page.url()).pathname).toBe(`/portal/manage/teams/${team.id}`);
  await expectNoSidewaysScroll(page);

  // Coming back to the add page through the links finds it ready: Next.js
  // keeps the page just left, hidden, with its DOM and its state.
  await main(page)
    .getByRole("link", { name: "Retour aux équipes" })
    .filter({ visible: true })
    .click();
  await expect(heading(page, "Équipes")).toBeVisible();
  await addTeamLink(page).click();
  await expect(heading(page, "Ajouter une équipe")).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(submit).toBeEnabled();
});

test("a running creation keeps the team form locked when the admin leaves", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Benjamines parties ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openTeams(page);

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/portal/manage/teams/new",
    async (route) => {
      if (route.request().method() === "POST") {
        await held;
      }
      await route.continue();
    },
  );

  await addTeamLink(page).click();
  await expect(heading(page, "Ajouter une équipe")).toBeVisible();
  const field = main(page)
    .getByLabel("Nom de l’équipe", { exact: true })
    .filter({ visible: true });
  // By type: the button's name becomes « Création… » while the creation runs.
  const submit = main(page)
    .locator("form button[type='submit']")
    .filter({ visible: true });
  await field.fill(name);
  await submit.click();
  await expect(submit).toBeDisabled();

  // Leaving and coming back to the kept page must not offer the same name
  // again (docs/lessons-learned.md, L62).
  const back = main(page)
    .getByRole("link", { name: "Retour aux équipes" })
    .filter({ visible: true });
  await back.click();
  await expect(heading(page, "Équipes")).toBeVisible();
  await page.goBack();
  await expect(heading(page, "Ajouter une équipe")).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveText("Création…");

  // The answer starts the page again, and does not move an admin who left.
  release();
  await expect(toast(page, "Équipe créée.").last()).toBeVisible();
  await expect(page).toHaveURL("/portal/manage/teams/new");
  await expect(submit).toBeEnabled();
  await expect(field).toHaveValue("");
  await page.unroute((url) => url.pathname === "/portal/manage/teams/new");

  // A later visit through the links is ready too.
  await closeToasts(page);
  await back.click();
  await expect(heading(page, "Équipes")).toBeVisible();
  await addTeamLink(page).click();
  await expect(heading(page, "Ajouter une équipe")).toBeVisible();
  await expect(field).toHaveValue("");
  await expect(submit).toBeEnabled();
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
    card.getByText("1 coach rattaché.", { exact: true }),
  ).toBeVisible();
  await card.getByRole("link", { name }).click();
  await expect(heading(page, name)).toBeVisible();

  // The header names the team's state and counts what the two sections list.
  await expect(main(page).getByText("Active", { exact: true })).toBeVisible();
  await expect(
    main(page).getByText("2 coachs dont 1 désactivé · 1 réservation", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("heading", { name: "Coachs rattachés" }),
  ).toBeVisible();
  // The attached list has no search of its own: the picker below is the only
  // place that looks a coach up (docs/DECISIONS.md, 064).
  await expect(main(page).getByRole("searchbox")).toHaveCount(0);
  await expect(
    main(page).getByRole("combobox", { name: "Rattacher un coach" }),
  ).toBeVisible();
  await expect(main(page).locator("[data-team-account]")).toHaveCount(2);
  await expect(
    main(page).locator(`[data-team-account="${gone.id}"]`),
  ).toContainText("Coach désactivé");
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
      "Cette équipe est désactivée. Réactivez-la pour rattacher un coach.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Rattacher un coach" }),
  ).toHaveCount(0);
  await expect(
    main(page).getByText("2 coachs dont 1 désactivé · 1 réservation", {
      exact: true,
    }),
  ).toBeVisible();
  await closeToasts(page);

  // Reactivating from the header brings the attach form back.
  await main(page).getByRole("button", { name: "Réactiver l’équipe" }).click();
  await expect(
    toast(
      page,
      "Équipe réactivée. Les coachs rattachés peuvent de nouveau la choisir.",
    ).last(),
  ).toBeVisible();
  await expect(main(page).getByText("Active", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Rattacher un coach" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});
