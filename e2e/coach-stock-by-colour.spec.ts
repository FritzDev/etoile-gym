// A coach books an article that counts its stock per colour: a colour, then a
// size, one basket line per size and colour, and a confirmation that takes
// only that line's stock. The colour filter needs stock in that colour
// (docs/DECISIONS.md, 081).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import { startingColourIds } from "../src/lib/catalogue/colors.ts";
import {
  type Accounts,
  basketLink,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  setCatalogueFilters,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const colourButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `Couleur ${name}`, exact: true });
const sizeButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `Taille ${name}`, exact: true });
const addButton = (page: Page) =>
  page
    .getByRole("button", { name: "Ajouter au panier", exact: true })
    .filter({ visible: true });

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

// An invented scrunchie counted per size and colour. Rouge: size 7 sold out,
// size 9 in stock. Bleu: sizes 7 and 9 in stock. Vert: nothing left.
async function scrunchie(accounts: Accounts, name: string) {
  const model = await accounts.client.articleModel.create({
    data: {
      name,
      stockByColour: true,
      categoryId: startingCategoryIds.TOP,
      colours: {
        create: [
          { colourId: startingColourIds.RED },
          { colourId: startingColourIds.BLUE },
          { colourId: startingColourIds.GREEN },
        ],
      },
    },
  });
  const stock = [
    ["RED", "7", 0],
    ["RED", "9", 2],
    ["BLUE", "7", 3],
    ["BLUE", "9", 4],
    ["GREEN", "7", 0],
  ] as const;
  const variants: Record<string, string> = {};
  for (const [
    sortOrder,
    [colour, sizeValue, availableQty],
  ] of stock.entries()) {
    const variant = await accounts.client.variant.create({
      data: {
        articleModelId: model.id,
        colourId: startingColourIds[colour],
        sizeValue,
        sizeType: "AGE",
        sortOrder,
        totalQty: 5,
        availableQty,
      },
    });
    variants[`${colour}-${sizeValue}`] = variant.id;
  }
  return { model, variants };
}

test("a coach picks a colour, then a size, and books two colours of one size", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Chouchou de gala ${token}`;
  const teamName = `Poussines — étoiles ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model, variants } = await scrunchie(accounts, name);

  await signIn(page, coach);
  await page.goto(`/portal/catalogue/${model.id}`);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  // The title names the colours with stock left; the choice keeps the others.
  await expect(
    main(page).locator("[data-colour-chip]").filter({ visible: true }),
  ).toHaveText(["Rouge", "Bleu"]);

  // The colour comes first: no size is offered before it, and a sold-out colour
  // cannot be chosen.
  await expect(colourButton(page, "Rouge")).toContainText("2/10");
  await expect(colourButton(page, "Bleu")).toContainText("7/10");
  await expect(colourButton(page, "Vert")).toBeDisabled();
  await expect(colourButton(page, "Vert")).toContainText("Épuisé");
  await expect(sizeButton(page, "7 ans")).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.screenshot({
    path: test.info().outputPath("article-colour-choice.png"),
  });

  // A tap on add before a colour explains what is missing.
  await addButton(page).click();
  await expect(toast(page, "Choisissez une couleur.").last()).toBeVisible();
  await closeToasts(page);

  // Red has size 7 sold out: it is shown as such and cannot be chosen.
  await colourButton(page, "Rouge").click();
  await expect(sizeButton(page, "7 ans")).toBeDisabled();
  await expect(sizeButton(page, "7 ans")).toContainText("Épuisé");
  await sizeButton(page, "9 ans").click();
  await expect(main(page).getByText("2 disponibles")).toBeVisible();
  await addButton(page).click();
  await expect(
    toast(page, "Ajouté au panier : 9 ans · Rouge × 1.").last(),
  ).toBeVisible();
  await closeToasts(page);

  // The same size in another colour is another line.
  await colourButton(page, "Bleu").click();
  // The size already chosen is kept: blue has it in stock.
  await expect(sizeButton(page, "9 ans")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(sizeButton(page, "9 ans")).toContainText("4/5");
  await addButton(page).click();
  await expect(
    toast(page, "Ajouté au panier : 9 ans · Bleu × 1.").last(),
  ).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("article-size-choice.png"),
  });

  await page.getByRole("link", { name: "Voir le panier" }).click();
  const lines = main(page).locator("li[data-basket-line]");
  await expect(lines).toHaveCount(2);
  await expect(lines.filter({ hasText: "9 ans · Rouge" })).toHaveCount(1);
  await expect(lines.filter({ hasText: "9 ans · Bleu" })).toHaveCount(1);

  const radio = main(page).getByRole("radio", { name: teamName, exact: true });
  await radio.locator("..").click();
  await expect(radio).toBeChecked();
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();
  const booked = main(page).locator('[data-outcome="booked"]');
  await expect(booked).toHaveCount(2);
  await expect(booked.filter({ hasText: "9 ans · Rouge" })).toContainText(
    "Réservé : 1 pièce.",
  );
  await expect(booked.filter({ hasText: "9 ans · Bleu" })).toContainText(
    "Réservé : 1 pièce.",
  );

  // Only the booked lines' stock went down.
  const stockOf = async () =>
    Object.fromEntries(
      (
        await accounts.client.variant.findMany({
          where: { articleModelId: model.id },
        })
      ).map((variant) => [variant.id, variant.availableQty]),
    );
  const after = await stockOf();
  expect(after[variants["RED-9"] ?? ""]).toBe(1);
  expect(after[variants["BLUE-9"] ?? ""]).toBe(3);
  expect(after[variants["BLUE-7"] ?? ""]).toBe(3);
  expect(after[variants["RED-7"] ?? ""]).toBe(0);
  await expect(basketLink(page)).toBeVisible();
});

test("the colour filter needs stock in that colour, and in that colour and size", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await scrunchie(accounts, `Chouchou filtré ${token}`);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await closeToasts(page);
  const list = `/portal/catalogue?q=${token}`;
  const listed = main(page).getByText(`Chouchou filtré ${token}`);

  await page.goto(list);
  await expect(listed).toBeVisible();
  // The card names only the colours with stock left.
  const card = main(page)
    .getByRole("listitem")
    .filter({ hasText: token })
    .filter({ visible: true });
  await expect(card).toContainText("Rouge · Bleu");
  await expect(card).not.toContainText("Vert");

  // Red has stock in size 9 only, and blue in both: size 7 is in stock for the
  // article, but not in red.
  await page.goto(`${list}&color=${startingColourIds.RED}`);
  await expect(listed).toBeVisible();
  await page.goto(`${list}&color=${startingColourIds.RED}&size=7`);
  await expect(listed).toHaveCount(0);
  await page.goto(`${list}&color=${startingColourIds.RED}&size=9`);
  await expect(listed).toBeVisible();
  await page.goto(`${list}&color=${startingColourIds.BLUE}&size=7`);
  await expect(listed).toBeVisible();

  // The filter sheet applies the same rule: red in size 7 has no stock, though
  // the article has red and has size 7 (the old rule would list it).
  await page.goto(list);
  await setCatalogueFilters(page, { size: "7 ans", color: "Rouge" });
  await expect(listed).toHaveCount(0);
  // Red off, blue on.
  await setCatalogueFilters(page, { color: ["Rouge", "Bleu"] });
  await expect(listed).toBeVisible();
});
