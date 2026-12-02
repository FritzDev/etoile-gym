// A coach looks for costumes on a phone: photos or placeholders, filters that
// combine, sizes grouped by type, sold-out and archived models, and stock that
// is read again on every load.
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import type { Category } from "../src/generated/prisma/enums.ts";
import {
  type StartingColourKey,
  startingColourIds,
} from "../src/lib/catalogue/colors.ts";
import {
  type Accounts,
  expect,
  expectNoSidewaysScroll,
  signIn,
  test,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const cardFor = (page: Page, name: string) =>
  main(page).getByRole("link").filter({ hasText: name });

async function createCatalogue(accounts: Accounts, token: string) {
  const client = accounts.client;
  const model = (name: string, category: Category) =>
    client.costumeModel.create({
      data: { name: `${name} ${token}`, category },
    });
  const variant = (
    costumeModelId: string,
    sizeValue: string | null,
    sizeType: "AGE" | "LETTER" | "ONE_SIZE" | "COLOR",
    totalQty: number,
    availableQty: number,
    options: {
      sortOrder?: number;
      archived?: boolean;
      colors?: StartingColourKey[];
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
        colors: {
          create: (options.colors ?? []).map((key) => ({
            colourId: startingColourIds[key],
          })),
        },
      },
    });

  const summer = await model("Tutus d’été", "BOTTOM");
  const summerSeven = await variant(summer.id, "7", "AGE", 5, 3, {
    sortOrder: 0,
    colors: ["RED"],
  });
  await variant(summer.id, "ADULT", "ONE_SIZE", 1, 1, {
    sortOrder: 1,
    colors: ["WHITE"],
  });
  await variant(summer.id, "8", "AGE", 4, 4, {
    sortOrder: 2,
    archived: true,
    colors: ["RED"],
  });

  const winter = await model("Tutus d’hiver", "TOP");
  await variant(winter.id, "7", "AGE", 2, 0, { colors: ["RED"] });

  const dress = await model("Robes étoilées", "DRESS_JUMPSUIT");
  await variant(dress.id, "M", "LETTER", 4, 2, { colors: ["BLUE"] });

  const pareo = await model("Paréo orangé", "BOTTOM");
  await variant(pareo.id, null, "COLOR", 4, 0, { colors: ["ORANGE"] });

  const archived = await model("Costume archivé", "TOP");
  await variant(archived.id, "7", "AGE", 5, 5, { colors: ["RED"] });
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

  await page
    .getByRole("navigation", { name: "Menu principal" })
    .getByRole("link", { name: "Catalogue" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Catalogue" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The tests share one database, so the journey keeps to this test's models:
  // a page holds only twenty rows now.
  await page.getByLabel("Nom du costume").fill(token);
  await page.getByRole("button", { name: "Rechercher" }).click();
  // Wait for the screen the search brings, not the one the test left: only
  // this test's four active models carry its token.
  await expect(
    main(page).getByText("4 costumes", { exact: true }),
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

  // Sold out is visible; archived models are hidden.
  await expect(winter).toHaveAttribute("data-sold-out", "true");
  await expect(winter).toContainText("Épuisé");
  await expect(winter.locator('[data-tone="danger"]')).toHaveText("Épuisé");
  await expect(main(page).getByText(catalogue.archived.name)).toHaveCount(0);

  // A category narrows the list without touching the other filters.
  await page.getByLabel("Catégorie").selectOption("TOP");
  await expect(winter).toBeVisible();
  await expect(summer).toHaveCount(0);
  await page.getByLabel("Catégorie").selectOption("");
  await expect(summer).toBeVisible();

  // Search ignores case and accents: « ete » finds « été ».
  await page.getByLabel("Nom du costume").fill(`tutus d'ete ${token}`);
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(summer).toBeVisible();
  await expect(winter).toHaveCount(0);
  await expect(dress).toHaveCount(0);

  await main(page).getByRole("link", { name: "Tout effacer" }).first().click();
  // The previous screen stays until the cleared one is ready: wait for the
  // cleared filters themselves, not for a card that was already visible.
  await expect(
    main(page).getByRole("link", { name: "Tout effacer" }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Nom du costume")).toHaveValue("");
  // The cleared list holds every test's rows: come back to this test's models,
  // which a page of twenty might not show.
  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(summer).toBeVisible();

  // A size lists only the models that offer it, with that size's availability.
  const size = page.getByLabel("Taille");
  await expect(
    size.locator('optgroup[label="Âge"] option[value="7"]'),
  ).toHaveCount(1);
  await size.selectOption({ label: "7 ans" });
  await expect(summer).toContainText("3 disponibles en 7 ans");
  await expect(winter).toContainText("0 disponible en 7 ans");
  await expect(dress).toHaveCount(0);

  // Availability is that of the chosen size, and the filters combine.
  await page.getByLabel("Disponibilité").selectOption("sold-out");
  await expect(winter).toBeVisible();
  await expect(summer).toHaveCount(0);
  await page.getByLabel("Disponibilité").selectOption("available");
  await expect(summer).toBeVisible();
  await expect(winter).toHaveCount(0);

  // The colour filter offers the active variants' colours, in the list's order,
  // with their swatch and their name, and the size filter no longer lists a
  // colour variant's label.
  const colourGroup = page.getByRole("group", { name: "Couleur" });
  await expect(colourGroup.getByRole("radio", { name: "Rouge" })).toHaveCount(
    1,
  );
  await expect(
    colourGroup
      .locator("label")
      .filter({ hasText: "Rouge" })
      .locator("[data-swatch]"),
  ).toHaveAttribute("data-swatch", "#e30613");
  await expect(
    colourGroup.getByRole("radio", { name: "Multicolore" }),
  ).toHaveCount(0);
  await expect(size.locator('optgroup[label="Couleur"]')).toHaveCount(0);
  await expect(size.locator('option[value="ORANGE"]')).toHaveCount(0);

  // A colour combines with the size: one variant must match both.
  await page.getByLabel("Disponibilité").selectOption("all");
  await colourGroup.getByRole("radio", { name: "Rouge" }).check();
  await expect(summer).toContainText("3 disponibles en 7 ans, rouge");
  await expect(winter).toContainText("0 disponible en 7 ans, rouge");
  await expect(dress).toHaveCount(0);

  // Sold out is worked out on the variants of that colour alone.
  await page.getByLabel("Disponibilité").selectOption("sold-out");
  await expect(winter).toBeVisible();
  await expect(summer).toHaveCount(0);
  await page.getByLabel("Disponibilité").selectOption("all");

  // The colour on its own counts every variant of it, and names it.
  await size.selectOption("");
  await expect(summer).toContainText("3 disponibles en rouge");
  await expect(dress).toHaveCount(0);

  await page
    .getByRole("group", { name: "Couleur" })
    .getByRole("radio", { name: "Orange" })
    .check();
  await expect(pareo).toHaveAttribute("data-sold-out", "true");
  await expect(pareo).toContainText("0 disponible en orange");

  // A colour that no active variant has is ignored, not filtered on.
  await page.goto(
    `/portal/catalogue?q=${token}&color=${startingColourIds.MULTICOLOUR}`,
  );
  await expect(
    page
      .getByRole("group", { name: "Couleur" })
      .getByRole("radio", { name: "Toutes" }),
  ).toBeChecked();
  await expect(summer).toBeVisible();

  // Back to the filters the rest of the journey uses.
  await page.getByLabel("Taille").selectOption("7 ans");
  await page.getByLabel("Disponibilité").selectOption("available");

  await page.getByLabel("Nom du costume").fill(token);
  await page.getByRole("button", { name: "Rechercher" }).click();
  await page.getByLabel("Catégorie").selectOption("TOP");
  await expect(
    main(page).getByText("Aucun costume ne correspond à ces filtres."),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  await main(page).getByRole("link", { name: "Tout effacer" }).first().click();
  await expect(page.getByLabel("Nom du costume")).toHaveValue("");
  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(summer).toBeVisible();

  // The detail shows each active size with what is available and owned.
  await summer.click();
  await expect(
    page.getByRole("heading", { level: 1, name: catalogue.summer.name }),
  ).toBeVisible();
  await expect(main(page).getByText("3 disponibles sur 5")).toBeVisible();
  await expect(main(page).getByText("1 disponible sur 1")).toBeVisible();
  await expect(main(page).getByText("Couleurs : Rouge")).toBeVisible();
  await expect(
    main(page).getByText("8 ans").filter({ visible: true }),
  ).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // A reservation lands: the next load reads the new stock, not a cache.
  await accounts.client.variant.update({
    where: { id: catalogue.summerSeven.id },
    data: { availableQty: 1 },
  });
  await page.reload();
  await expect(main(page).getByText("1 disponible sur 5")).toBeVisible();
  await expect(main(page).getByText("3 disponibles sur 5")).toHaveCount(0);
});
