// An admin counts an article's stock by colour, and no longer: the switch, the
// quantities of each size and colour, the refusal while something is out, and
// the forms that then ask for a colour (docs/DECISIONS.md, 080).
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import { startingColourIds } from "../src/lib/catalogue/colors.ts";
import {
  type Accounts,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true }).filter({ visible: true });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const stockSwitch = (page: Page) =>
  page.getByRole("switch", { name: "Stock par couleur" });
const shown = (page: Page, text: string) => toast(page, text).last();
const card = (page: Page, label: string) =>
  main(page)
    .getByRole("listitem")
    .filter({
      has: page.locator("p.font-medium", {
        hasText: new RegExp(`^${label}$`),
      }),
    });

// The detail screen is a page on a computer and three tabs on a phone.
async function showTab(page: Page, name: "Infos" | "Tailles") {
  const tab = main(page).getByRole("tab", { name, exact: true });
  if (await tab.isVisible()) {
    // A tap before the page is hydrated does nothing: tap again until it shows.
    await expect(async () => {
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true", {
        timeout: 500,
      });
    }).toPass();
  }
}

// A scrunchie counted per size, in two colours, with invented quantities.
async function scrunchie(accounts: Accounts, name: string) {
  const model = await accounts.client.articleModel.create({
    data: {
      name,
      categoryId: startingCategoryIds.TOP,
      colours: {
        create: [
          { colourId: startingColourIds.RED },
          { colourId: startingColourIds.BLUE },
        ],
      },
    },
  });
  const variants = [];
  for (const [sortOrder, [sizeValue, totalQty]] of [
    ["7", 5],
    ["8", 3],
  ].entries()) {
    variants.push(
      await accounts.client.variant.create({
        data: {
          articleModelId: model.id,
          sizeValue: String(sizeValue),
          sizeType: "AGE",
          sortOrder,
          totalQty: Number(totalQty),
          availableQty: Number(totalQty),
        },
      }),
    );
  }
  return { model, variants };
}

async function openArticle(page: Page, accounts: Accounts, id: string) {
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await page.goto(`/portal/manage/catalogue/${id}`);
  await expect(heading(page)).toBeVisible();
  // A phone shows one tab at a time, and a tap before hydration does nothing.
  await expect(async () => {
    await showTab(page, "Tailles");
    await expect(stockSwitch(page)).toBeVisible({ timeout: 1_000 });
  }).toPass();
}

test("an admin counts an article by colour and then no longer", async ({
  page,
  accounts,
}) => {
  const { model } = await scrunchie(accounts, "Chouchou de l'essai");
  await openArticle(page, accounts, model.id);
  await expect(stockSwitch(page)).toBeEnabled();
  await expect(stockSwitch(page)).toHaveAttribute("aria-checked", "false");

  await stockSwitch(page).click();
  // Nothing changes before the admin confirms: the form starts at 0 per colour.
  await expect(field(page, "7 ans, Rouge : quantité")).toHaveValue("0");
  await field(page, "7 ans, Rouge : quantité").fill("3");
  await field(page, "7 ans, Bleu : quantité").fill("2");
  await field(page, "8 ans, Rouge : quantité").fill("1");
  await field(page, "8 ans, Bleu : quantité").fill("2");
  await expectNoSidewaysScroll(page);
  await button(page, "Compter par couleur").click();
  await expect(
    shown(page, "Le stock est maintenant compté par couleur."),
  ).toBeVisible();

  await expect(stockSwitch(page)).toHaveAttribute("aria-checked", "true");
  for (const [label, total] of [
    ["7 ans · Rouge", "3"],
    ["7 ans · Bleu", "2"],
    ["8 ans · Rouge", "1"],
    ["8 ans · Bleu", "2"],
  ]) {
    await expect(
      card(page, label).locator('[data-quantity="total"]'),
    ).toHaveText(total);
  }
  // The old sizes are archived, not deleted.
  expect(
    await accounts.client.variant.count({
      where: {
        articleModelId: model.id,
        colourId: null,
        archivedAt: { not: null },
      },
    }),
  ).toBe(2);

  // A new size asks for one of the article's colours.
  await closeToasts(page);
  await field(page, "Type de taille").selectOption("LETTER");
  await field(page, "Taille").selectOption("S");
  await field(page, "Stock total").fill("4");
  await button(page, "Ajouter la taille").click();
  await expect(
    main(page).getByText(
      "Cette taille doit avoir une couleur : l’article compte son stock par couleur.",
    ),
  ).toBeVisible();
  await field(page, "Couleur").selectOption({ label: "Rouge" });
  await button(page, "Ajouter la taille").click();
  await expect(shown(page, "Taille ajoutée.")).toBeVisible();
  await expect(card(page, "S · Rouge")).toBeVisible();

  // Turning it off asks the quantity of each size again, colours together.
  await closeToasts(page);
  await stockSwitch(page).click();
  await field(page, "7 ans : quantité").fill("5");
  await field(page, "8 ans : quantité").fill("3");
  await field(page, "S : quantité").fill("4");
  await button(page, "Ne plus compter par couleur").click();
  await expect(
    shown(page, "Le stock n’est plus compté par couleur."),
  ).toBeVisible();
  await expect(stockSwitch(page)).toHaveAttribute("aria-checked", "false");
  await expect(
    card(page, "7 ans").locator('[data-quantity="total"]'),
  ).toHaveText("5");
  await expect(card(page, "7 ans · Rouge")).toHaveCount(0);
});

test("a form left open is closed when another admin switched first", async ({
  page,
  accounts,
}) => {
  const { model } = await scrunchie(accounts, "Chouchou doublé");
  await openArticle(page, accounts, model.id);

  await stockSwitch(page).click();
  await field(page, "7 ans, Rouge : quantité").fill("3");
  // Another admin turns the switch on while this form is open.
  await accounts.client.articleModel.update({
    where: { id: model.id },
    data: { stockByColour: true },
  });
  await button(page, "Compter par couleur").click();

  // The form closes, so submitting again cannot undo the other admin's change.
  await expect(button(page, "Compter par couleur")).toHaveCount(0);
  await expect(button(page, "Ne plus compter par couleur")).toHaveCount(0);
  await expect(stockSwitch(page)).toHaveAttribute("aria-checked", "true");
});

test("the switch is refused while something is reserved, in French", async ({
  page,
  accounts,
}) => {
  const { model, variants } = await scrunchie(accounts, "Chouchou réservé");
  const first = variants[0];
  if (!first) {
    throw new Error("no variant");
  }
  await accounts.client.variant.update({
    where: { id: first.id },
    data: { availableQty: 4 },
  });
  await openArticle(page, accounts, model.id);

  await expect(stockSwitch(page)).toBeDisabled();
  await expect(
    main(page).getByText(
      "Impossible de changer le mode de stock : 1 pièce en réservation ou en prêt. Attendez leur retour.",
    ),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("a colour of the article cannot be removed while a size counts in it", async ({
  page,
  accounts,
}) => {
  const { model } = await scrunchie(accounts, "Chouchou coloré");
  await accounts.client.articleModel.update({
    where: { id: model.id },
    data: { stockByColour: true },
  });
  await accounts.client.variant.updateMany({
    where: { articleModelId: model.id },
    data: { archivedAt: new Date() },
  });
  await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
      colourId: startingColourIds.BLUE,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 2,
      availableQty: 2,
    },
  });
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await page.goto(`/portal/manage/catalogue/${model.id}`);

  await showTab(page, "Infos");
  await page.getByRole("checkbox", { name: "Bleu", exact: true }).uncheck();
  await page
    .getByRole("button", { name: "Enregistrer", exact: true })
    .filter({ visible: true })
    .click();

  await expect(
    shown(
      page,
      "Une taille compte son stock dans cette couleur : retirez d’abord la taille.",
    ),
  ).toBeVisible();
});
