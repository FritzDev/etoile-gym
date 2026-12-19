// A coach looks for costumes on a phone: photos or placeholders, filters that
// combine, only in-stock models and sizes, sold-out sizes on a direct costume
// link, archived models, and stock that is read again on every load.
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  type StartingCategoryKey,
  startingCategoryIds,
} from "../src/lib/catalogue/categories.ts";
import {
  type StartingColourKey,
  startingColourIds,
} from "../src/lib/catalogue/colors.ts";
import {
  type Accounts,
  addCostumeToBasket,
  chooseCatalogueCategory,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  mainNavLink,
  setCatalogueFilters,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const cardFor = (page: Page, name: string) =>
  main(page).getByRole("link").filter({ hasText: name });

async function createCatalogue(accounts: Accounts, token: string) {
  const client = accounts.client;
  const model = (
    name: string,
    category: StartingCategoryKey,
    colours: StartingColourKey[] = [],
  ) =>
    client.costumeModel.create({
      data: {
        name: `${name} ${token}`,
        categoryId: startingCategoryIds[category],
        colours: {
          create: colours.map((key) => ({ colourId: startingColourIds[key] })),
        },
      },
    });
  const variant = (
    costumeModelId: string,
    sizeValue: string,
    sizeType: "AGE" | "LETTER" | "ONE_SIZE",
    totalQty: number,
    availableQty: number,
    options: {
      sortOrder?: number;
      archived?: boolean;
    } = {},
  ) =>
    client.variant.create({
      data: {
        costumeModelId,
        sizeValue,
        sizeType,
        sortOrder: options.sortOrder ?? 0,
        totalQty,
        availableQty,
        archivedAt: options.archived ? new Date() : null,
      },
    });

  const summer = await model("Tutus d’été", "BOTTOM", ["RED"]);
  const summerSeven = await variant(summer.id, "7", "AGE", 5, 3, {
    sortOrder: 0,
  });
  await variant(summer.id, "ADULT", "ONE_SIZE", 1, 1, {
    sortOrder: 1,
  });
  await variant(summer.id, "11", "AGE", 4, 4, {
    sortOrder: 2,
    archived: true,
  });

  const winter = await model("Tutus d’hiver", "TOP", ["RED"]);
  await variant(winter.id, "7", "AGE", 2, 0);

  const dress = await model("Robes étoilées", "DRESS_JUMPSUIT", ["BLUE"]);
  await variant(dress.id, "M", "LETTER", 4, 2);

  const pareo = await model("Paréo orangé", "BOTTOM", ["ORANGE"]);
  await variant(pareo.id, "CHILD", "ONE_SIZE", 4, 0);

  const archived = await model("Costume archivé", "TOP", ["RED"]);
  await variant(archived.id, "7", "AGE", 5, 5);
  await client.costumeModel.update({
    where: { id: archived.id },
    data: { archivedAt: new Date() },
  });

  return { summer, summerSeven, winter, dress, pareo, archived };
}

test("a coach browses the catalogue and sees the stock as it is now", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const catalogue = await createCatalogue(accounts, token);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await closeToasts(page);

  await mainNavLink(page, "Catalogue").click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Catalogue" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The tests share one database, so the journey keeps to this test's models:
  // a page holds only twenty rows now.
  await page.getByLabel("Nom de l’article").fill(token);
  await page.getByRole("button", { name: "Rechercher", exact: true }).click();
  // Wait for the screen the search brings, not the one the test left: only
  // this test's two in-stock models carry its token.
  await expect(
    main(page).getByText("2 articles", { exact: true }),
  ).toBeVisible();

  const summer = cardFor(page, catalogue.summer.name);
  const winter = cardFor(page, catalogue.winter.name);
  const dress = cardFor(page, catalogue.dress.name);
  const pareo = cardFor(page, catalogue.pareo.name);

  // A card has a placeholder photo, the name, the category and what is left.
  await expect(summer).toBeVisible();
  await expect(summer.locator('[data-photo="placeholder"]')).toBeVisible();
  await expect(summer).toContainText("Bas");
  await expect(summer).toContainText("4 disponibles");
  await expect(summer).toContainText("Rouge");

  // Sold-out and archived models are not listed.
  await expect(dress).toBeVisible();
  await expect(winter).toHaveCount(0);
  await expect(pareo).toHaveCount(0);
  await expect(main(page).getByText(catalogue.archived.name)).toHaveCount(0);
  await expect(main(page).getByText("Épuisé")).toHaveCount(0);

  // A coach cannot reach an archived model by changing the address either.
  await page.goto(`/portal/catalogue?q=${token}&state=all`);
  await expect(
    main(page).getByText("2 articles", { exact: true }),
  ).toBeVisible();
  await expect(main(page).getByText(catalogue.archived.name)).toHaveCount(0);
  await page.goto(`/portal/catalogue/${catalogue.archived.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Page introuvable" }),
  ).toBeVisible();
  // An old address that still carries `availability` is ignored without an
  // error: the list opens whole, with no availability control.
  await page.goto(`/portal/catalogue?q=${token}&availability=sold-out`);
  await expect(
    main(page).getByText("2 articles", { exact: true }),
  ).toBeVisible();
  await expect(winter).toHaveCount(0);
  await expect(main(page).locator('input[name="availability"]')).toHaveCount(0);
  await expect(
    main(page).getByText("Disponibilité", { exact: true }),
  ).toHaveCount(0);

  // A category chip narrows the list without touching the other filters.
  await chooseCatalogueCategory(page, "Bas");
  await expect(summer).toBeVisible();
  await expect(dress).toHaveCount(0);
  await chooseCatalogueCategory(page, "all");
  await expect(dress).toBeVisible();

  // Search ignores case and accents: « ete » finds « été ».
  await page.getByLabel("Nom de l’article").fill(`tutus d'ete ${token}`);
  await page.getByRole("button", { name: "Rechercher", exact: true }).click();
  await expect(summer).toBeVisible();
  await expect(winter).toHaveCount(0);
  await expect(dress).toHaveCount(0);

  // The search's own clear button empties the field.
  await main(page).getByRole("link", { name: "Effacer la recherche" }).click();
  // The address loses the term; the old page stays in the document meanwhile.
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBeNull();
  // The field follows the address too: it never keeps a term the list dropped.
  await expect(page.getByLabel("Nom de l’article")).toHaveValue("");
  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(summer).toBeVisible();

  // The filter offers only sizes in stock: the pareo's sold-out « TU enfant »
  // and the summer costume's archived « 11 ans » are not there. The options
  // cover the whole catalogue, so the archived size is one no other test uses.
  const filterTrigger = page.getByRole("button", {
    name: "Filtres",
    exact: true,
  });
  if (await filterTrigger.isVisible()) {
    await filterTrigger.click();
    const sheet = page.locator("[data-slot='dialog-content']");
    await expect(
      sheet.getByRole("button", { name: "7 ans", exact: true }),
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: "TU enfant", exact: true }),
    ).toHaveCount(0);
    await expect(
      sheet.getByRole("button", { name: "11 ans", exact: true }),
    ).toHaveCount(0);
    await sheet.getByRole("button", { name: "Fermer" }).click();
    await expect(sheet).toBeHidden();
  } else {
    const sidebar = page
      .locator("[data-slot='catalogue-filters']")
      .filter({ visible: true });
    await expect(
      sidebar.getByRole("radio", { name: "7 ans", exact: true }),
    ).toHaveCount(1);
    await expect(
      sidebar.getByRole("radio", { name: "TU enfant", exact: true }),
    ).toHaveCount(0);
    await expect(
      sidebar.getByRole("radio", { name: "11 ans", exact: true }),
    ).toHaveCount(0);
  }

  // A size lists only the models with that size in stock, with that size's
  // availability.
  await setCatalogueFilters(page, { size: "7 ans" });
  await expect(
    main(page).getByText("1 article", { exact: true }),
  ).toBeVisible();
  // The card says the count is that size's, so it cannot look like the total.
  await expect(summer).toContainText("3 disponibles en 7 ans");
  await expect(winter).toHaveCount(0);
  await expect(dress).toHaveCount(0);

  // The colour filter offers the in-stock models' colours, with their swatch
  // and their name. The sold-out pareo's orange is not offered.
  await setCatalogueFilters(page, { color: "Rouge" });
  await expect(summer).toBeVisible();
  await expect(dress).toHaveCount(0);
  await expect
    .poll(() => new URL(page.url()).searchParams.get("availability"))
    .toBeNull();

  // A colour combines with the size: the model must offer both.
  await setCatalogueFilters(page, { size: "Toutes les tailles" });
  await expect(summer).toContainText("4 disponibles en rouge");
  await expect(dress).toHaveCount(0);

  // A colour only a sold-out model has is not offered, and an address that
  // names it is ignored rather than filtered on.
  await page.goto(
    `/portal/catalogue?q=${token}&color=${startingColourIds.ORANGE}`,
  );
  await expect(summer).toBeVisible();
  await expect(dress).toBeVisible();

  // A colour that no active model has is ignored, not filtered on.
  await page.goto(
    `/portal/catalogue?q=${token}&color=${startingColourIds.MULTICOLOUR}`,
  );
  await expect(summer).toBeVisible();
  await expect(dress).toBeVisible();

  // Back to a combination with no result: the empty state offers a way out.
  await setCatalogueFilters(page, { size: "7 ans" });
  await chooseCatalogueCategory(page, "Hauts");
  await expect(
    main(page).getByText("Aucun article ne correspond à ces filtres."),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  await main(page).getByRole("link", { name: "Tout effacer" }).first().click();
  await expect(page.getByLabel("Nom de l’article")).toHaveValue("");
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    // On a computer the filter column follows the address too: « Tout effacer »
    // unchecks the radios it was holding, so « Filtrer » cannot re-apply the
    // filters the list no longer has.
    const sidebar = page
      .locator("[data-slot='catalogue-filters']")
      .filter({ visible: true });
    await expect(sidebar.locator('input[name="size"]:checked')).toHaveAttribute(
      "value",
      "",
    );
    await expect(
      sidebar.locator('input[name="category"]:checked'),
    ).toHaveAttribute("value", "");
  }
  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(summer).toBeVisible();

  // The detail shows each active size with what is available and owned.
  await summer.click();
  await expect(
    page.getByRole("heading", { level: 1, name: catalogue.summer.name }),
  ).toBeVisible();
  // Next.js keeps the catalogue's placeholders in the hidden previous page.
  await expect(
    main(page).locator('[data-photo="placeholder"]').filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    main(page).getByText("Rouge", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Taille 7 ans" }),
  ).toContainText("3/5");
  await expect(
    main(page).getByRole("button", { name: "Taille TU adulte" }),
  ).toContainText("1/1");
  // An archived size is not offered.
  await expect(
    main(page).getByRole("button", { name: "Taille 11 ans" }),
  ).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Several sizes choose none for the coach: the quantity waits for a size,
  // and the add button stays tappable to explain that.
  await expect(
    main(page).getByRole("button", { name: "Ajouter au panier" }),
  ).toBeEnabled();
  await expect(main(page).getByLabel("Quantité")).toBeDisabled();

  // A cleared field takes the next digit as it is typed: the clamp waits for
  // the field to be left, so « 5 » never becomes « 15 ».
  await main(page).getByRole("button", { name: "Taille 7 ans" }).click();
  const quantity = main(page).getByLabel("Quantité");
  await quantity.fill("");
  await quantity.press("5");
  await expect(quantity).toHaveValue("5");
  await quantity.fill("0");
  await quantity.blur();
  await expect(quantity).toHaveValue("1");

  // Adding picks the size and the quantity.
  await addCostumeToBasket(page, "7 ans", 2);
  await expect(
    toast(page, "Ajouté au panier : 7 ans × 2.").last(),
  ).toBeVisible();

  // A reservation lands: the next load reads the new stock, not a cache.
  await accounts.client.variant.update({
    where: { id: catalogue.summerSeven.id },
    data: { availableQty: 1 },
  });
  await page.reload();
  await expect(
    main(page).getByRole("button", { name: "Taille 7 ans" }),
  ).toContainText("1/5");
  await expect(
    main(page).getByText("Rouge", { exact: true }).filter({ visible: true }),
  ).toBeVisible();

  // A sold out size is disabled and cannot be chosen, so it cannot be added.
  await page.goto(`/portal/catalogue/${catalogue.winter.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: catalogue.winter.name }),
  ).toBeVisible();
  const soldOut = main(page).getByRole("button", { name: "Taille 7 ans" });
  await expect(soldOut).toBeDisabled();
  await expect(soldOut).toContainText("Épuisé");
  await expect(
    main(page).getByRole("button", { name: "Ajouter au panier" }),
  ).toBeDisabled();
  await expect(main(page).getByLabel("Quantité")).toBeDisabled();
});
