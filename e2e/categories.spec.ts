// Categories (« Catégories ») end to end: an admin keeps the list from a
// phone, the article forms and both catalogue filters offer only active
// categories, and a deactivated category stays on the article that has it
// (docs/DECISIONS.md, 067).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import {
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  mainNav,
  openManage,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const categoryRow = (page: Page, name: string) =>
  main(page).locator("[data-category]").filter({ hasText: name });
const categoryMenu = (page: Page, name: string) =>
  categoryRow(page, name).getByRole("button", {
    name: `Actions pour la catégorie ${name}`,
  });
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");

async function openCategories(page: Page) {
  await openManage(page);
  await main(page)
    .getByRole("link", { name: /^Catégories/ })
    .click();
  await expect(heading(page, "Catégories")).toBeVisible();
}

// The state filter is a select on a computer and a row of links on a phone.
async function chooseState(page: Page, state: "deactivated" | "all") {
  const select = main(page).getByLabel("Statut").filter({ visible: true });
  if (await select.isVisible()) {
    await select.selectOption(state);
    return;
  }
  const label = state === "deactivated" ? "Désactivées" : "Toutes";
  await main(page)
    .getByRole("link", { name: label, exact: true })
    .filter({ visible: true })
    .click();
}

test("an admin keeps the categories, and a new one reaches the screens without a deployment", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const created = `Perruques ${token}`;
  const renamed = `Perruques dorées ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openCategories(page);

  // The four starting categories, with their symbols, in their order.
  for (const [name, symbol] of [
    ["Bas", "👖"],
    ["Hauts", "👕"],
    ["Robes & combis", "👗"],
    ["Accessoires", "🎀"],
  ] as const) {
    await expect(categoryRow(page, name)).toContainText(symbol);
  }
  await expectNoSidewaysScroll(page);

  // A category is created on its own page and goes last.
  await main(page).getByRole("link", { name: "Ajouter une catégorie" }).click();
  await expect(heading(page, "Ajouter une catégorie")).toBeVisible();
  await main(page).getByLabel("Nom de la catégorie").fill(created);
  await main(page).getByLabel("Symbole").fill("🎭");
  await main(page).getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(heading(page, "Catégories")).toBeVisible();
  await expect(toast(page, "Catégorie créée.").last()).toBeVisible();
  await expect(categoryRow(page, created)).toContainText("🎭");
  await expect(categoryRow(page, created)).toContainText(
    "Aucun article dans cette catégorie.",
  );
  await closeToasts(page);

  // A duplicate name is refused with a French message.
  await main(page).getByRole("link", { name: "Ajouter une catégorie" }).click();
  await main(page).getByLabel("Nom de la catégorie").fill(created);
  await main(page).getByLabel("Symbole").fill("🎩");
  await main(page).getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(
    toast(page, "Une catégorie porte déjà ce nom.").last(),
  ).toBeVisible();
  await expect(heading(page, "Ajouter une catégorie")).toBeVisible();
  await closeToasts(page);
  await main(page).getByRole("link", { name: "Retour aux catégories" }).click();
  await expect(heading(page, "Catégories")).toBeVisible();

  // A row moves up, and the first one cannot move further.
  const up = (name: string) =>
    main(page).getByRole("button", { name: `Monter la catégorie ${name}` });
  const down = (name: string) =>
    main(page).getByRole("button", { name: `Descendre la catégorie ${name}` });
  await up(created).click();
  await expect(toast(page, "Catégorie déplacée.").last()).toBeVisible();
  await closeToasts(page);
  await expect(categoryRow(page, created)).toBeVisible();
  // The swap above took the created category's place: Bas is the first row.
  await up("Bas").click();
  await expect(
    toast(page, "C’est déjà la première catégorie.").last(),
  ).toBeVisible();
  await closeToasts(page);
  await down(created).click();
  await expect(toast(page, "Catégorie déplacée.").last()).toBeVisible();
  await closeToasts(page);

  // The category's own page renames it and changes its symbol, and the
  // breadcrumb names it.
  await categoryRow(page, created).getByRole("link").click();
  await expect(heading(page, created)).toBeVisible();
  // The trail belongs to the computer's chrome: it names the category on a
  // wide screen only (docs/DECISIONS.md, 061).
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    const trail = page.getByRole("navigation", { name: "Fil d’Ariane" });
    await expect(trail.getByText(created, { exact: true })).toBeVisible();
  }
  // Next.js keeps the pages already visited in the document: the new page's
  // form is still there, hidden (docs/lessons-learned.md, L6).
  const editForm = main(page).locator("form").filter({ visible: true });
  await expect(editForm.getByLabel("Nom de la catégorie")).toHaveValue(created);
  await editForm.getByLabel("Nom de la catégorie").fill(renamed);
  await editForm.getByLabel("Symbole").fill("👑");
  await editForm.getByRole("button", { name: "Enregistrer" }).click();
  await expect(toast(page, "Catégorie enregistrée.").last()).toBeVisible();
  // The stack sits over the back link on a phone
  // (docs/lessons-learned.md, L29).
  await closeToasts(page);
  await main(page).getByRole("link", { name: "Retour aux catégories" }).click();
  await expect(heading(page, "Catégories")).toBeVisible();
  const row = categoryRow(page, renamed);
  await expect(row).toContainText("👑");
  await closeToasts(page);

  // An article model of the new category appears in the coach catalogue and its
  // filters find it, with the current symbol and name.
  const model = await accounts.client.articleModel.create({
    data: {
      name: `Couronnes scène ${token}`,
      categoryId: (
        await accounts.client.articleCategory.findFirstOrThrow({
          where: { name: renamed },
        })
      ).id,
    },
  });
  await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
      sizeValue: "ADULT",
      sizeType: "ONE_SIZE",
      sortOrder: 0,
      totalQty: 4,
      availableQty: 4,
    },
  });
  await page.goto("/portal/catalogue");
  await expect(page.getByLabel("Nom de l’article")).toBeVisible();
  const filterTrigger = page.getByRole("button", { name: /^Filtres/ });
  if (await filterTrigger.isVisible()) {
    await filterTrigger.click();
    const sheet = dialog(page);
    await expect(
      sheet.getByRole("button", { name: `${renamed}`, exact: true }),
    ).toBeVisible();
    await sheet.getByRole("button", { name: "Fermer" }).click();
    await expect(
      page.getByRole("link", { name: `${renamed}`, exact: true }),
    ).toBeVisible();
  } else {
    await expect(
      page.getByRole("radio", { name: `${renamed}`, exact: true }),
    ).toBeVisible();
  }
  // The new article form offers the category an admin just created.
  await page.goto("/portal/manage/catalogue/new");
  await expect(
    page.getByRole("radio", { name: `${renamed}`, exact: true }),
  ).toBeVisible();

  // An old address value is ignored: the list still opens, unfiltered.
  await page.goto("/portal/catalogue?category=TOP");
  await expect(page.getByLabel("Nom de l’article")).toBeVisible();
  // The chips are a phone's; a computer shows the same choice as a radio.
  const allChips = page.getByRole("link", { name: "Tous", exact: true });
  if (await allChips.isVisible()) {
    await expect(allChips).toHaveAttribute("aria-current", "true");
  } else {
    await expect(
      page.getByRole("radio", { name: "Toutes les catégories" }),
    ).toBeChecked();
  }

  // Deactivating the category keeps it on its article, and takes it out of
  // every offer.
  await openCategories(page);
  await categoryMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await dialog(page)
    .getByRole("button", { name: "Désactiver la catégorie" })
    .click();
  await expect(
    toast(
      page,
      "Catégorie désactivée. Elle n’est plus proposée, mais les articles qui l’ont la gardent.",
    ).last(),
  ).toBeVisible();
  await expect(categoryRow(page, renamed)).toHaveCount(0);
  await chooseState(page, "deactivated");
  await expect(categoryRow(page, renamed)).toContainText("Désactivée");
  await closeToasts(page);
  await categoryMenu(page, renamed).click();
  await page.getByRole("menuitem", { name: "Réactiver" }).click();
  await expect(
    toast(
      page,
      "Catégorie réactivée. Elle est de nouveau proposée dans les articles et les filtres.",
    ).last(),
  ).toBeVisible();
  await expect(categoryRow(page, renamed)).toHaveCount(0);
  await closeToasts(page);
});

test("a deactivated category stays on its article, but no article can newly take it", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Capeaux ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openCategories(page);

  // A category with an article on it.
  await main(page).getByRole("link", { name: "Ajouter une catégorie" }).click();
  await main(page).getByLabel("Nom de la catégorie").fill(name);
  await main(page).getByLabel("Symbole").fill("🧥");
  await main(page).getByRole("button", { name: "Créer la catégorie" }).click();
  await expect(heading(page, "Catégories")).toBeVisible();
  await closeToasts(page);
  const category = await accounts.client.articleCategory.findFirstOrThrow({
    where: { name },
  });
  const model = await accounts.client.articleModel.create({
    data: {
      name: `Capes de scène ${token}`,
      categoryId: category.id,
    },
  });

  // Deactivate it: the model keeps it, and can keep it when it is edited.
  await page.reload();
  await expect(categoryRow(page, name)).toContainText(
    "1 article dans cette catégorie.",
  );
  await categoryMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Désactiver" }).click();
  await dialog(page)
    .getByRole("button", { name: "Désactiver la catégorie" })
    .click();
  await closeToasts(page);

  await page.goto(`/portal/manage/catalogue/${model.id}`);
  await expect(heading(page, `Capes de scène ${token}`)).toBeVisible();
  const kept = page.getByRole("radio", {
    name: `${name} (désactivée)`,
    exact: true,
  });
  await expect(kept).toBeChecked();
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(toast(page, "Article enregistré.").last()).toBeVisible();
  await expect(
    (
      await accounts.client.articleModel.findFirstOrThrow({
        where: { id: model.id },
      })
    ).categoryId,
  ).toBe(category.id);
  await closeToasts(page);

  // A new article cannot take it.
  await page.goto("/portal/manage/catalogue/new");
  await expect(page.getByRole("radio", { name, exact: true })).toHaveCount(0);
  // The coach catalogue does not offer it either.
  await page.goto("/portal/catalogue");
  await expect(page.getByLabel("Nom de l’article")).toBeVisible();
  const filterTrigger = page.getByRole("button", { name: /^Filtres/ });
  if (await filterTrigger.isVisible()) {
    await filterTrigger.click();
    await expect(
      dialog(page).getByRole("button", { name: `${name}`, exact: true }),
    ).toHaveCount(0);
    await dialog(page).getByRole("button", { name: "Fermer" }).click();
  } else {
    await expect(
      page.getByRole("radio", { name: `${name}`, exact: true }),
    ).toHaveCount(0);
  }
  // The article itself still names its category, symbol included.
  await page.goto(`/portal/catalogue/${model.id}`);
  await expect(
    main(page).getByText(`🧥 ${name}`, { exact: true }),
  ).toBeVisible();
});

test("a running creation keeps the category form locked when the admin leaves", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Chapeaux partis ${token}`;
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openCategories(page);

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/portal/manage/categories/new",
    async (route) => {
      if (route.request().method() === "POST") {
        await held;
      }
      await route.continue();
    },
  );

  await main(page).getByRole("link", { name: "Ajouter une catégorie" }).click();
  await expect(heading(page, "Ajouter une catégorie")).toBeVisible();
  await main(page).getByLabel("Nom de la catégorie").fill(name);
  await main(page).getByLabel("Symbole").fill("🎩");
  // By type, not by name: the button's accessible name becomes « Création… »
  // while the creation runs, so a locator built on its resting name stops
  // matching.
  const submit = main(page).locator("form button[type='submit']");
  await submit.click();
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveText("Création…");

  // The admin goes elsewhere while the creation is still running, then comes
  // back to the kept page with the browser's back button: it must not offer to
  // create the same name twice (docs/lessons-learned.md, L62).
  await main(page).getByRole("link", { name: "Retour aux catégories" }).click();
  await expect(heading(page, "Catégories")).toBeVisible();
  await page.goBack();
  await expect(heading(page, "Ajouter une catégorie")).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveText("Création…");

  // The answer starts the page again, and does not move an admin who left.
  release();
  await expect(toast(page, "Catégorie créée.").last()).toBeVisible();
  await expect(page).toHaveURL("/portal/manage/categories/new");
  await expect(submit).toBeEnabled();
  await expect(main(page).getByLabel("Nom de la catégorie")).toHaveValue("");
  await expect(
    accounts.client.articleCategory.findFirstOrThrow({ where: { name } }),
  ).resolves.toMatchObject({ name });

  await page.unroute((url) => url.pathname === "/portal/manage/categories/new");
  await closeToasts(page);
});

test("the categories list is reached from the Gestion side menu on a computer", async ({
  page,
  accounts,
}) => {
  // The computer layout: its side menu and its three coach links.
  await page.setViewportSize({ width: 1280, height: 900 });
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);

  // The four coach links; Gestion is not one of them.
  await expect(mainNav(page).getByRole("link")).toHaveText([
    "Accueil",
    "Catalogue",
    "Mes réservations",
  ]);
  await openManage(page);
  await page
    .getByRole("navigation", { name: "Gestion" })
    .getByRole("link", { name: "Catégories" })
    .click();
  await expect(heading(page, "Catégories")).toBeVisible();
  // The side menu marks the section, and the breadcrumb names the list.
  await expect(
    page
      .getByRole("navigation", { name: "Gestion" })
      .getByRole("link", { name: "Catégories" }),
  ).toHaveAttribute("aria-current", "page");
  await expectNoSidewaysScroll(page);
});

test("a coach cannot open the category admin", async ({ page, accounts }) => {
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);

  for (const path of [
    "/portal/manage/categories",
    "/portal/manage/categories/new",
    `/portal/manage/categories/${startingCategoryIds.BOTTOM}`,
  ]) {
    await page.goto(path);

    await expect(
      page.getByRole("heading", { level: 1, name: "Page introuvable" }),
    ).toBeVisible();
    await expect(main(page).getByText("Catégories")).toHaveCount(0);
  }
});

// Keeps the starting categories of the other specs intact: this file only
// changes categories it invented.
test("the starting categories are still active before the next spec", async ({
  accounts,
}) => {
  expect(
    await accounts.client.articleCategory.count({
      where: {
        id: { in: Object.values(startingCategoryIds) },
        deactivatedAt: null,
      },
    }),
  ).toBe(4);
});
