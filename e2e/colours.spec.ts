// Colours (« Couleurs ») end to end: an admin keeps the list from a phone, the
// model forms and the catalogue filter offer only active colours, and a
// deactivated colour stays on the article that has it (docs/DECISIONS.md, 045).
import { randomUUID } from "node:crypto";
import type { Locator, Page, Request } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import { startingColourIds } from "../src/lib/catalogue/colors.ts";
import {
  type Accounts,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  openManage,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const colourRow = (page: Page, name: string) =>
  main(page)
    .locator("[data-colour]")
    .filter({ hasText: name })
    .filter({ visible: true });
const colourMenu = (page: Page, name: string) =>
  colourRow(page, name).getByRole("button", {
    name: `Actions pour la couleur ${name}`,
  });
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");
// Returning to the list after a creation adds the server refresh and the push
// to a full round-trip: on a loaded CI runner it can pass 5 s
// (docs/lessons-learned.md, L38).
async function expectColoursList(page: Page) {
  await expect(heading(page, "Couleurs")).toBeVisible({ timeout: 15_000 });
}

// The opening animation scales and moves the panel for 100 ms, so one sample
// can catch a frame: poll the value each assertion makes, never one dimension
// and then the others (docs/lessons-learned.md, L54). A missing box must fail
// the poll, not satisfy it: each caller turns null into a value it rejects.
const panelBox = async (panel: Locator) => panel.boundingBox();

// The list reads one page at a time, so a test finds its colour by searching
// for it, as an admin would. A create or rename can refresh the screen just as
// the term is typed; if the address does not take the term, type it into the
// replacement form and submit once more. A row that is still slow after the
// address took the term gets one longer wait, not another search.
async function findColour(page: Page, name: string) {
  const found = colourRow(page, name);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await main(page)
      .getByPlaceholder("Nom de la couleur")
      .filter({ visible: true })
      .fill(name);
    await main(page)
      .getByRole("button", { name: "Rechercher" })
      .filter({ visible: true })
      .click();
    try {
      // A filled term that never reaches the address means the refresh
      // replaced the form under the submit.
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
    // A full server render of the filtered list can pass 5 s on a loaded
    // runner (docs/lessons-learned.md, L38).
    await expect(found).toBeVisible({ timeout: 15_000 });
    return found;
  }
  throw new Error("the colour search never took the term");
}

async function openColours(page: Page) {
  await openManage(page);
  await main(page)
    .getByRole("link", { name: /^Couleurs/ })
    .click();
  await expectColoursList(page);
}

// The add button sits in the header, as on the accounts list (docs/DECISIONS.md,
// 059); a colour is created on its own page.
async function openNewColour(page: Page) {
  await main(page).getByRole("link", { name: "Ajouter une couleur" }).click();
  await expect(heading(page, "Ajouter une couleur")).toBeVisible();
  return main(page).locator("form").filter({ visible: true });
}

async function createColour(page: Page, name: string, hex: string) {
  const form = await openNewColour(page);
  await form.getByLabel("Nom de la couleur").fill(name);
  await form.getByLabel("Nuance").fill(hex);
  await form.getByRole("button", { name: "Créer la couleur" }).click();
  // The page returns to the list it created the row for.
  await expectColoursList(page);
  await expect(toast(page, "Couleur créée.").last()).toBeVisible();
  await findColour(page, name);
}

async function openEditColour(page: Page, name: string) {
  await colourMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Modifier" }).click();
  return dialog(page);
}

async function createModelWithColour(
  accounts: Accounts,
  name: string,
  colourId: string,
) {
  const model = await accounts.client.articleModel.create({
    data: {
      name,
      categoryId: startingCategoryIds.BOTTOM,
      colours: { create: [{ colourId }] },
    },
  });
  const variant = await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
      sizeValue: "M",
      sizeType: "LETTER",
      sortOrder: 0,
      totalQty: 4,
      availableQty: 4,
    },
  });
  return { model, variant };
}

test("an admin keeps colours from a phone, and a rename shows in the catalogue", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const created = `Corail ${token}`;
  const renamed = `Corail vif ${token}`;
  const modelName = `Robes corail ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openColours(page);

  await createColour(page, created, "#ff7f50");
  await closeToasts(page);

  // The actions open from the keyboard too; each run also taps them.
  await colourMenu(page, created).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Modifier" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: "Modifier" })).toBeHidden();

  // The swatch is shown with the name, never alone.
  const row = colourRow(page, created);
  await expect(row.locator("[data-swatch]").first()).toHaveAttribute(
    "data-swatch",
    "#ff7f50",
  );
  await expect(row.getByText(created, { exact: true })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Rename, change the swatch and the order, then deactivate and reactivate.
  const editForm = await openEditColour(page, created);
  await editForm.getByLabel("Nom de la couleur").fill(renamed);
  await editForm.getByLabel("Nuance").fill("#00bcd4");
  await editForm.getByLabel("Ordre").fill("1");
  await editForm.getByRole("button", { name: "Enregistrer" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(toast(page, "Couleur enregistrée.").last()).toBeVisible();
  const renamedRow = await findColour(page, renamed);
  await expect(renamedRow.locator("[data-swatch]").first()).toHaveAttribute(
    "data-swatch",
    "#00bcd4",
  );
  await closeToasts(page);

  await colourMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await dialog(page)
    .getByRole("button", { name: "Désactiver la couleur" })
    .click();
  await expect(
    toast(
      page,
      "Couleur désactivée. Elle n’est plus proposée, mais les articles qui l’ont la gardent.",
    ).last(),
  ).toBeVisible();
  // The list shows the active colours by default: the deactivated row leaves
  // it, and is read only when the status filter asks for it.
  await expect(colourRow(page, renamed)).toHaveCount(0);
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("deactivated");
  await expect(await findColour(page, renamed)).toContainText("Désactivée");
  await closeToasts(page);
  await colourMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Réactiver" }).click();
  await expect(
    toast(
      page,
      "Couleur réactivée. Elle est de nouveau proposée dans les articles et le filtre.",
    ).last(),
  ).toBeVisible();
  // Reactivating keeps the filter: the row leaves the deactivated list.
  await expect(colourRow(page, renamed)).toHaveCount(0);
  await expect(
    main(page).getByLabel("Statut").filter({ visible: true }),
  ).toHaveValue("deactivated");
  await closeToasts(page);

  // An article model that carries the colour shows its current name, and the
  // filter offers that name too.
  const colour = await accounts.client.colour.findFirstOrThrow({
    where: { name: renamed },
  });
  await createModelWithColour(accounts, modelName, colour.id);
  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(page.getByLabel("Nom de l’article")).toBeVisible();
  const filterTrigger = page.getByRole("button", { name: /^Filtres/ });
  if (await filterTrigger.isVisible()) {
    await filterTrigger.click();
    const sheet = dialog(page);
    await expect(
      sheet.getByRole("checkbox", { name: renamed, exact: true }),
    ).toHaveCount(1);
    await expect(
      sheet.getByRole("checkbox", { name: created, exact: true }),
    ).toHaveCount(0);
    await sheet.getByRole("button", { name: "Fermer" }).click();
  } else {
    await expect(
      page.getByRole("checkbox", { name: renamed, exact: true }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("checkbox", { name: created, exact: true }),
    ).toHaveCount(0);
  }
  await expect(
    main(page).getByText("1 article", { exact: true }),
  ).toBeVisible();
  await main(page).getByRole("link").filter({ hasText: modelName }).click();
  await expect(heading(page, modelName)).toBeVisible();
  await expect(
    main(page).getByText(renamed, { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("the add page starts again from the default swatch and the next order", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Défauts ${token}`;
  const second = `Défauts bis ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openColours(page);
  const highest = await accounts.client.colour.aggregate({
    _max: { sortOrder: true },
  });
  const nextSortOrder = (highest._max.sortOrder ?? -1) + 1;

  const form = await openNewColour(page);
  await expect(form.getByLabel("Nom de la couleur")).toHaveValue("");
  await expect(form.getByLabel("Nuance")).toHaveValue("#000000");
  await expect(form.getByLabel("Ordre")).toHaveValue(String(nextSortOrder));

  // Creating without touching the swatch uses the default one.
  await form.getByLabel("Nom de la couleur").fill(name);
  await form.getByRole("button", { name: "Créer la couleur" }).click();
  await expectColoursList(page);
  await expect(toast(page, "Couleur créée.").last()).toBeVisible();
  expect(
    await accounts.client.colour.findFirstOrThrow({ where: { name } }),
  ).toMatchObject({ hex: "#000000", sortOrder: nextSortOrder });
  await closeToasts(page);

  // Opening the add page again shows a blank form with the default swatch and
  // the next order, not the colour just made: Next.js keeps the left page with
  // its state (cacheComponents), so the form resets and remounts its fields.
  const again = await openNewColour(page);
  await expect(again.getByLabel("Nom de la couleur")).toHaveValue("");
  await expect(again.getByLabel("Nuance")).toHaveValue("#000000");
  await expect(again.getByLabel("Ordre")).toHaveValue(
    String(nextSortOrder + 1),
  );

  // A colour made with its own swatch must not come back on the next visit.
  await again.getByLabel("Nom de la couleur").fill(second);
  await again.getByLabel("Nuance").fill("#123456");
  await again.getByRole("button", { name: "Créer la couleur" }).click();
  await expectColoursList(page);
  await expect(
    await accounts.client.colour.findFirstOrThrow({ where: { name: second } }),
  ).toMatchObject({ hex: "#123456", sortOrder: nextSortOrder + 1 });
  await closeToasts(page);

  const third = await openNewColour(page);
  await expect(third.getByLabel("Nom de la couleur")).toHaveValue("");
  await expect(third.getByLabel("Nuance")).toHaveValue("#000000");
  await expect(third.getByLabel("Ordre")).toHaveValue(
    String(nextSortOrder + 2),
  );
});

// A push from the action would fetch the list.
const coloursListRequest = (request: Request) =>
  new URL(request.url()).pathname === "/portal/manage/colours";

test("leaving the add page while a colour is created keeps the admin there", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Départ ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openColours(page);

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/portal/manage/colours/new",
    async (route) => {
      if (route.request().method() === "POST") {
        await held;
      }
      await route.continue();
    },
  );

  const form = await openNewColour(page);
  await form.getByLabel("Nom de la couleur").fill(name);
  await form.getByLabel("Nuance").fill("#778899");
  await form.getByRole("button", { name: "Créer la couleur" }).click();
  await expect(
    main(page).getByRole("button", { name: "Création…" }),
  ).toBeDisabled();

  // The admin goes elsewhere while the creation is still running.
  await page
    .getByRole("link", { name: "Etoile Gym Espace comité" })
    .filter({ visible: true })
    .click();
  const home = heading(page, "Accueil");
  await expect(home).toBeVisible();
  // A push from the action would fetch the list. Record those requests from
  // before the answer arrives, then read them after the success toast — the
  // point where a push would start — so a slow action cannot exhaust the window
  // that must catch the navigation (docs/lessons-learned.md, L45).
  const listRequests: string[] = [];
  const recordListRequest = (request: Request) => {
    if (
      coloursListRequest(request) &&
      !request.headers()["next-router-prefetch"]
    ) {
      listRequests.push(request.url());
    }
  };
  page.on("request", recordListRequest);
  try {
    release();
    await expect(toast(page, "Couleur créée.").last()).toBeVisible();
    // A push leaves at once with the toast: this settle covers React's next
    // tick, never the action's round trip.
    await page.waitForTimeout(1_000);
    expect(listRequests).toEqual([]);
    await expect(page).toHaveURL("/portal");
    await expect(home).toBeVisible();
  } finally {
    release();
    page.off("request", recordListRequest);
  }
  await page.unroute((url) => url.pathname === "/portal/manage/colours/new");

  // The next visit starts again, with its button enabled.
  await closeToasts(page);
  await openColours(page);
  const fresh = await openNewColour(page);
  await expect(fresh.getByLabel("Nom de la couleur")).toHaveValue("");
  await expect(fresh.getByLabel("Nuance")).toHaveValue("#000000");
  await expect(
    fresh.getByRole("button", { name: "Créer la couleur" }),
  ).toBeEnabled();
});

test("a running creation keeps the colour form locked when the admin leaves", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Retour ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openColours(page);

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/portal/manage/colours/new",
    async (route) => {
      if (route.request().method() === "POST") {
        await held;
      }
      await route.continue();
    },
  );

  const form = await openNewColour(page);
  await form.getByLabel("Nom de la couleur").fill(name);
  // By type: the button's name becomes « Création… » while the creation runs.
  const submit = form.locator("button[type='submit']");
  await submit.click();
  await expect(submit).toBeDisabled();

  // Leaving and coming back to the kept page must not offer the same name
  // again (docs/lessons-learned.md, L62).
  await main(page).getByRole("link", { name: "Retour aux couleurs" }).click();
  await expectColoursList(page);
  await page.goBack();
  await expect(heading(page, "Ajouter une couleur")).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveText("Création…");

  release();
  await expect(toast(page, "Couleur créée.").last()).toBeVisible();
  await expect(page).toHaveURL("/portal/manage/colours/new");
  await expect(submit).toBeEnabled();
  await expect(form.getByLabel("Nom de la couleur")).toHaveValue("");
  await page.unroute((url) => url.pathname === "/portal/manage/colours/new");

  // A later visit through the links is ready too.
  await closeToasts(page);
  await main(page).getByRole("link", { name: "Retour aux couleurs" }).click();
  await expectColoursList(page);
  const later = await openNewColour(page);
  await expect(later.getByLabel("Nom de la couleur")).toHaveValue("");
  await expect(
    later.getByRole("button", { name: "Créer la couleur" }),
  ).toBeEnabled();
});

test("the list offers an add button, and the add page goes back to it", async ({
  page,
  accounts,
}) => {
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openColours(page);

  // The add form is no longer inside the list.
  await expect(
    main(page)
      .locator("form")
      .filter({ has: page.getByPlaceholder("Nouvelle couleur") }),
  ).toHaveCount(0);
  await main(page).getByRole("link", { name: "Ajouter une couleur" }).click();
  await expect(heading(page, "Ajouter une couleur")).toBeVisible();
  await expectNoSidewaysScroll(page);

  await main(page).getByRole("link", { name: "Retour aux couleurs" }).click();
  await expectColoursList(page);
});

test("a row re-reads a colour another admin changed before it is saved", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const original = `Rouge test ${token}`;
  const renamed = `Rouge vif ${token}`;
  const other = `Autre ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openColours(page);
  await createColour(page, original, "#e30613");
  await closeToasts(page);
  await createColour(page, other, "#008000");
  await closeToasts(page);

  // Another admin renames the first colour while this screen still shows it.
  await accounts.client.colour.updateMany({
    where: { name: original },
    data: { name: renamed },
  });

  // Any action here refreshes the screen from the database: the renamed row
  // must show the new name, and its edit form must open on it.
  const otherForm = await openEditColour(page, other);
  await otherForm.getByLabel("Nuance").fill("#007000");
  await otherForm.getByRole("button", { name: "Enregistrer" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(toast(page, "Couleur enregistrée.").last()).toBeVisible();
  await closeToasts(page);

  await findColour(page, renamed);

  // Saving only the swatch must not write the stale name back.
  const renamedForm = await openEditColour(page, renamed);
  await expect(renamedForm.getByLabel("Nom de la couleur")).toHaveValue(
    renamed,
  );
  await renamedForm.getByLabel("Nuance").fill("#00bcd4");
  await renamedForm.getByRole("button", { name: "Enregistrer" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(toast(page, "Couleur enregistrée.").last()).toBeVisible();
  await expect(
    accounts.client.colour.findFirstOrThrow({ where: { name: renamed } }),
  ).resolves.toMatchObject({ name: renamed });
});

test("a deactivated colour stays on its article but is no longer offered", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const colourName = `Sable ${token}`;
  const modelName = `Tenues sable ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openColours(page);
  await createColour(page, colourName, "#c2b280");
  await closeToasts(page);

  const colour = await accounts.client.colour.findFirstOrThrow({
    where: { name: colourName },
  });
  const { model } = await createModelWithColour(accounts, modelName, colour.id);

  // The model form offers the active colour, and the catalogue filter does too.
  await page.goto(`/portal/manage/catalogue/${model.id}`);
  await expect(heading(page, modelName)).toBeVisible();
  await expect(
    main(page).getByText(`Couleurs : ${colourName}`, { exact: true }),
  ).toBeVisible();
  const checkbox = page.getByRole("checkbox", {
    name: colourName,
    exact: true,
  });
  await expect(checkbox).toBeChecked();
  await page.goto("/portal/catalogue");
  await expect(page.getByLabel("Nom de l’article")).toBeVisible();
  const offeredTrigger = page.getByRole("button", { name: /^Filtres/ });
  if (await offeredTrigger.isVisible()) {
    await offeredTrigger.click();
    await expect(
      dialog(page).getByRole("checkbox", { name: colourName, exact: true }),
    ).toHaveCount(1);
    await dialog(page).getByRole("button", { name: "Fermer" }).click();
  } else {
    await expect(
      page.getByRole("checkbox", { name: colourName, exact: true }),
    ).toHaveCount(1);
  }

  // An admin deactivates it: the offer goes, the model keeps it.
  await openColours(page);
  await findColour(page, colourName);
  await colourMenu(page, colourName).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await dialog(page)
    .getByRole("button", { name: "Désactiver la couleur" })
    .click();
  await expect(
    toast(
      page,
      "Couleur désactivée. Elle n’est plus proposée, mais les articles qui l’ont la gardent.",
    ).last(),
  ).toBeVisible();
  await closeToasts(page);

  await page.goto(`/portal/manage/catalogue/${model.id}`);
  await expect(
    main(page).getByText(`Couleurs : ${colourName}`, { exact: true }),
  ).toBeVisible();
  // A new article cannot take it.
  await page.goto("/portal/manage/catalogue/new");
  await expect(
    page.getByRole("checkbox", { name: colourName, exact: true }),
  ).toHaveCount(0);

  // The existing model offers it as a deactivated colour, and can drop it.
  await page.goto(`/portal/manage/catalogue/${model.id}`);
  const kept = page.getByRole("checkbox", {
    name: `${colourName} (désactivée)`,
    exact: true,
  });
  await expect(kept).toBeChecked();
  await kept.uncheck();
  // The page also holds « Enregistrer la photo »: match this form's button only.
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(toast(page, "Article enregistré.").last()).toBeVisible();
  await expect(
    main(page).getByText(`Couleurs : ${colourName}`, { exact: true }),
  ).toHaveCount(0);
  await closeToasts(page);

  // The catalogue filter does not offer a deactivated colour, even though the
  // article that still had it is active.
  await page.goto("/portal/catalogue");
  await expect(page.getByLabel("Nom de l’article")).toBeVisible();
  const goneTrigger = page.getByRole("button", { name: /^Filtres/ });
  if (await goneTrigger.isVisible()) {
    await goneTrigger.click();
    await expect(
      dialog(page).getByRole("checkbox", { name: colourName, exact: true }),
    ).toHaveCount(0);
    await dialog(page).getByRole("button", { name: "Fermer" }).click();
  } else {
    await expect(
      page.getByRole("checkbox", { name: colourName, exact: true }),
    ).toHaveCount(0);
  }
});

test("a confirm dialog cannot be dismissed while its action runs", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Maintien ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openColours(page);
  await createColour(page, name, "#556b2f");
  await closeToasts(page);

  // Hold the action's answer until this test releases it: an Escape in that
  // time must not take the question away. The dialog closes with the fresh
  // render instead. Releasing from the test, not a timer, leaves no timing
  // margin that a slow CI run could exhaust.
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/portal\/manage\/colours/, async (route) => {
    if (route.request().method() === "POST") {
      await held;
    }
    await route.continue();
  });

  await colourMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await dialog(page)
    .getByRole("button", { name: "Désactiver la couleur" })
    .click();
  // The button is disabled while the action runs: put focus back on the panel,
  // as a reader would before pressing Escape.
  await dialog(page).focus();
  await page.keyboard.press("Escape");
  // Outlast the dialog's 100 ms exit animation: a panel on its way out is
  // still "visible" for a frame, which would prove nothing.
  await page.waitForTimeout(250);
  try {
    await expect(dialog(page)).toBeVisible();
  } finally {
    // The action waited for the whole check: let its answer through.
    release();
  }

  await expect(
    toast(
      page,
      "Couleur désactivée. Elle n’est plus proposée, mais les articles qui l’ont la gardent.",
    ).last(),
  ).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  await page.unroute(/\/portal\/manage\/colours/);
});

test("a confirm dialog is a bottom sheet on a phone and centred on a computer", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Feuille ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, admin);
  await openColours(page);
  await createColour(page, name, "#2e8b57");
  await closeToasts(page);

  await colourMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  const panel = dialog(page);
  await expect(
    panel.getByRole("heading", { name: "Désactiver cette couleur ?" }),
  ).toBeVisible();
  await expect(panel.getByText(name, { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Garder" })).toBeVisible();
  await expect(panel.locator("svg.lucide-x")).toBeVisible();

  // The phone's sheet touches both sides and the bottom of the screen. Poll:
  // the panel's 100 ms opening animation scales it down for a moment.
  await expect
    .poll(async () => Math.round((await panelBox(panel))?.width ?? -1))
    .toBe(390);
  await expect
    .poll(async () => (await panelBox(panel))?.x ?? Number.POSITIVE_INFINITY)
    .toBeLessThan(2);
  await expect
    .poll(async () => {
      const box = await panelBox(panel);
      return box ? box.y + box.height : -1;
    })
    .toBeGreaterThan(838);

  // The focus stays inside the dialog, and Escape closes it.
  await panel.getByRole("button", { name: "Garder" }).focus();
  for (let index = 0; index < 5; index += 1) {
    await page.keyboard.press("Tab");
    // A keyboard Tab may land on the focus guards around the panel for one
    // tick before they send it back inside.
    await expect
      .poll(() =>
        panel.evaluate((node) => node.contains(document.activeElement)),
      )
      .toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  // On a computer it is a centred panel, not a sheet.
  await page.setViewportSize({ width: 1280, height: 900 });
  await colourMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await expect(panel).toBeVisible();
  await expect
    .poll(async () => Math.round((await panelBox(panel))?.width ?? -1))
    .toBe(480);
  await expect
    .poll(async () =>
      Math.round((await panelBox(panel))?.x ?? Number.NEGATIVE_INFINITY),
    )
    .toBeGreaterThan(300);
  await expect
    .poll(async () =>
      Math.round((await panelBox(panel))?.y ?? Number.NEGATIVE_INFINITY),
    )
    .toBeGreaterThan(20);
  await expect
    .poll(async () => {
      const box = await panelBox(panel);
      return box ? box.y + box.height : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(880);
  await panel.getByRole("button", { name: "Garder" }).click();
  await expect(panel).toBeHidden();

  // The tablet range keeps the phone's sheet (docs/design/redesign/README.md).
  await page.setViewportSize({ width: 768, height: 900 });
  await colourMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await expect(panel).toBeVisible();
  await expect
    .poll(async () => Math.round((await panelBox(panel))?.width ?? -1))
    .toBe(768);
  await expect
    .poll(async () => (await panelBox(panel))?.x ?? Number.POSITIVE_INFINITY)
    .toBeLessThan(2);
  await expect
    .poll(async () => {
      const box = await panelBox(panel);
      return box ? box.y + box.height : -1;
    })
    .toBeGreaterThan(898);
});

test("a coach cannot open the colour admin", async ({ page, accounts }) => {
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);

  for (const path of ["/portal/manage/colours", "/portal/manage/colours/new"]) {
    await page.goto(path);

    await expect(
      page.getByRole("heading", { level: 1, name: "Page introuvable" }),
    ).toBeVisible();
    await expect(main(page).getByText("Couleurs")).toHaveCount(0);
  }
});

// Keeps the starting colours of the other specs intact: this file only changes
// colours it invented.
test("the starting colours are still active before the next spec", async ({
  accounts,
}) => {
  expect(
    await accounts.client.colour.count({
      where: {
        id: { in: Object.values(startingColourIds) },
        deactivatedAt: null,
      },
    }),
  ).toBe(17);
});
