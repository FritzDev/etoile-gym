// A coach fills a basket from several models and confirms it. A line with too
// little stock is not booked and stays with what is left; the other lines are
// booked and leave the basket. The same test checks that the basket survives a
// reload, stays with its account on a shared phone, and cannot be confirmed
// once booking is closed.
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  type Accounts,
  basketLink,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  signIn,
  signOut,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
const basketLines = (page: Page) => main(page).locator("li[data-basket-line]");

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

async function createModel(
  accounts: Accounts,
  name: string,
  variants: {
    label: string;
    sizeValue: string;
    totalQty: number;
    availableQty: number;
  }[],
) {
  const model = await accounts.client.costumeModel.create({
    data: { name, category: "BOTTOM" },
  });
  const created = [];
  for (const [sortOrder, variant] of variants.entries()) {
    created.push(
      await accounts.client.variant.create({
        data: {
          costumeModelId: model.id,
          sizeValue: variant.sizeValue,
          sizeType: "AGE",
          sortOrder,
          totalQty: variant.totalQty,
          availableQty: variant.availableQty,
        },
      }),
    );
  }
  return { model, variants: created };
}

async function addFromModel(
  page: Page,
  modelId: string,
  modelName: string,
  label: string,
  quantity: number,
) {
  await page.goto(`/portal/catalogue/${modelId}`);
  await expect(heading(page, modelName)).toBeVisible();
  const row = main(page).getByRole("listitem").filter({ hasText: label });
  await row.getByLabel("Quantité", { exact: true }).fill(String(quantity));
  await row.getByRole("button", { name: `Ajouter ${label} au panier` }).click();
  await expect(
    toast(page, `Ajouté au panier : ${label} × ${quantity}.`).last(),
  ).toBeVisible();
}

// The radio itself is sr-only: the coach taps the chip around it, so the test
// clicks that label rather than the clipped input.
async function chooseTeam(page: Page, name: string) {
  const radio = main(page).getByRole("radio", { name, exact: true });
  await radio.locator("..").click();
  await expect(radio).toBeChecked();
}

async function openBasket(page: Page) {
  // From a costume's focused screen the tab bar is hidden: its own link is the
  // way to the basket (docs/DECISIONS.md, 055). From a tab screen, the tab bar
  // or the top bar's basket button does it.
  const fromModel = page.getByRole("link", { name: "Voir le panier" });
  if (await fromModel.isVisible()) {
    await fromModel.click();
  } else {
    await closeToasts(page);
    await basketLink(page).click();
  }
  await expect(heading(page, "Panier")).toBeVisible();
}

test("a basket with a short line books the rest and keeps what is left", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Tutus du gala ${token}`;
  const teamName = `Poussines — pirates ${token}`;
  const shortLabel = "5 ans";
  const enoughLabel = "10 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model, variants } = await createModel(accounts, modelName, [
    { label: shortLabel, sizeValue: "5", totalQty: 5, availableQty: 2 },
    { label: enoughLabel, sizeValue: "10", totalQty: 5, availableQty: 5 },
  ]);
  const [short, enough] = variants;
  if (!short || !enough) {
    throw new Error("the test model needs two sizes");
  }

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, shortLabel, 3);
  await addFromModel(page, model.id, modelName, enoughLabel, 2);

  // Hold the stock read: while it runs, the lines say they are being read, not
  // that the stock is unknown.
  let releaseStock!: () => void;
  const heldStock = new Promise<void>((resolve) => {
    releaseStock = resolve;
  });
  await page.route("**/portal/basket", async (route) => {
    const request = route.request();
    const body = request.postDataBuffer()?.toString("utf8") ?? "";
    if (request.method() === "POST" && body.includes("variantIds")) {
      await heldStock;
    }
    await route.continue();
  });
  await openBasket(page);
  await expect(basketLines(page).getByText("Lecture du stock…")).toHaveCount(2);
  releaseStock();
  await expect(
    basketLines(page)
      .filter({ hasText: shortLabel })
      .getByText("2 disponibles"),
  ).toBeVisible();
  await page.unroute("**/portal/basket");
  await expect(
    main(page)
      .getByRole("note")
      .filter({ hasText: "Le panier ne réserve rien" }),
  ).toBeVisible();
  await expect(
    main(page)
      .getByText(
        "Le panier ne réserve rien : le stock n’est retiré qu’à la confirmation.",
      )
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(basketLines(page)).toHaveCount(2);
  await expect(
    main(page).getByText("Vous en demandez 3, il n’en reste que 2."),
  ).toBeVisible();
  // The stepper writes the basket like the field does.
  const enoughLine = basketLines(page).filter({ hasText: enoughLabel });
  await enoughLine
    .getByRole("button", { name: "Diminuer la quantité" })
    .click();
  await expect(enoughLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "1",
  );
  await enoughLine
    .getByRole("button", { name: "Augmenter la quantité" })
    .click();
  await expect(enoughLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "2",
  );
  await expectNoSidewaysScroll(page);

  // The basket survives a reload: it is on the phone, not in a page's memory.
  await page.reload();
  await expect(heading(page, "Panier")).toBeVisible();
  await expect(basketLines(page)).toHaveCount(2);
  await expect(
    basketLines(page)
      .filter({ hasText: shortLabel })
      .getByText("2 disponibles"),
  ).toBeVisible();

  await chooseTeam(page, teamName);
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();

  const result = main(page).locator('[data-result="booked"]');
  await expect(result).toBeVisible();
  // The result replaces the form: focus must not stay on the document.
  await expect(result.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(result.locator('[data-outcome="booked"]')).toContainText(
    "Réservé : 2 pièces.",
  );
  const shortResult = result.locator('[data-outcome="short"]');
  await expect(shortResult).toContainText("Stock insuffisant");
  await expect(shortResult).toContainText(
    "Il en reste 2, vous en demandiez 3. Vérifiez le panier.",
  );

  // The booked line left; the short one stayed with what was left.
  await expect(basketLines(page)).toHaveCount(1);
  const remaining = basketLines(page).first();
  await expect(remaining).toContainText(shortLabel);
  await expect(remaining.getByLabel("Quantité", { exact: true })).toHaveValue(
    "2",
  );
  await expect(remaining).not.toContainText(enoughLabel);
  await expectNoSidewaysScroll(page);

  // « Vérifier le panier » brings the form back: focus returns to the lines
  // instead of the document.
  await page.getByRole("button", { name: "Vérifier le panier" }).click();
  await expect(result).toBeHidden();
  await expect(
    main(page).getByRole("heading", { level: 2, name: "Lignes du panier" }),
  ).toBeFocused();

  const reservations = await accounts.client.reservation.findMany({
    where: { coachId: coach.id },
    include: { lines: true },
  });
  expect(reservations).toHaveLength(1);
  expect(reservations[0]?.teamName).toBe(teamName);
  expect(reservations[0]?.lines).toEqual([
    expect.objectContaining({ variantId: enough.id, quantity: 2 }),
  ]);
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: short.id },
      })
    ).availableQty,
  ).toBe(2);
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: enough.id },
      })
    ).availableQty,
  ).toBe(3);

  // Filling still works while booking is closed, but confirming says why not.
  await accounts.client.bookingWindow.update({
    where: { id: 1 },
    data: { closedAt: new Date() },
  });
  await page.reload();
  await expect(
    main(page)
      .getByText("Les réservations sont fermées.")
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirmer la réservation" }),
  ).toBeDisabled();
  // The chosen team stays selected for the next basket.
  await expect(
    main(page).getByRole("radio", { name: teamName, exact: true }),
  ).toBeChecked();

  // Another coach on the same phone gets their own, empty basket.
  const other = await accounts.newUser({ role: "COACH" });
  await signOut(page);
  await signIn(page, other);
  await openBasket(page);
  await expect(
    main(page).getByRole("heading", {
      level: 2,
      name: "Votre panier est vide",
    }),
  ).toBeVisible();
  await expect(
    main(page).getByText(
      "Ajoutez des tailles depuis le catalogue. Rien n’est retiré du stock avant la confirmation.",
    ),
  ).toBeVisible();

  // The first coach still has their short line when they come back.
  await signOut(page);
  await signIn(page, coach);
  await openBasket(page);
  await expect(basketLines(page)).toHaveCount(1);
  await expect(basketLines(page).first()).toContainText(shortLabel);
});

test("a failed stock read after a confirmation is retried when a line is removed", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Justaucorps du gala ${token}`;
  const teamName = `Poussines — relecture ${token}`;
  const bookedLabel = "4 ans";
  const firstShortLabel = "6 ans";
  const secondShortLabel = "8 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model } = await createModel(accounts, modelName, [
    { label: bookedLabel, sizeValue: "4", totalQty: 5, availableQty: 5 },
    { label: firstShortLabel, sizeValue: "6", totalQty: 2, availableQty: 2 },
    { label: secondShortLabel, sizeValue: "8", totalQty: 2, availableQty: 2 },
  ]);

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, bookedLabel, 1);
  await addFromModel(page, model.id, modelName, firstShortLabel, 3);
  await addFromModel(page, model.id, modelName, secondShortLabel, 3);
  await openBasket(page);

  // The screen's first stock read must finish before the failing ones start.
  await expect(
    basketLines(page)
      .filter({ hasText: bookedLabel })
      .getByText("5 disponibles"),
  ).toBeVisible();

  // Every stock read from here on fails; the confirmation itself still runs.
  let stockReads = 0;
  await page.route("**/portal/basket", async (route) => {
    const request = route.request();
    const body = request.postDataBuffer()?.toString("utf8") ?? "";
    if (request.method() === "POST" && body.includes("variantIds")) {
      stockReads += 1;
      await route.abort();
      return;
    }
    await route.continue();
  });

  await chooseTeam(page, teamName);
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();

  // One line was booked; the two short lines stay and need a fresh read.
  await expect(basketLines(page)).toHaveCount(2);
  const failure =
    "Le stock n’a pas pu être vérifié. Rechargez la page avant de confirmer.";
  await expect(main(page).getByText(failure)).toBeVisible();
  const readsAfterConfirmation = stockReads;

  // Removing a line must not accept the read that just failed: the remaining
  // line is read again instead of keeping the values from before the booking.
  await basketLines(page)
    .filter({ hasText: firstShortLabel })
    .getByRole("button", { name: `Retirer ${modelName} ${firstShortLabel}` })
    .click();
  await expect(basketLines(page)).toHaveCount(1);
  await expect.poll(() => stockReads).toBeGreaterThan(readsAfterConfirmation);
});

test("a lost answer is retried with the same submission, even after an edit", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Robes du gala ${token}`;
  const label = "7 ans";
  const teamName = `Robes ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  const team = await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  // The coach may pick another team before retrying: the stored booking is
  // still the first team's, and the result must not claim otherwise.
  const otherTeamName = `Robes bis ${token}`;
  await accounts.newTeam({ name: otherTeamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model, variants } = await createModel(accounts, modelName, [
    { label, sizeValue: "7", totalQty: 5, availableQty: 5 },
  ]);
  const variant = variants[0];
  if (!variant) {
    throw new Error("the test model needs a size");
  }

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, label, 2);
  await openBasket(page);

  // The server receives the request, but its answer never reaches the phone.
  // Reading the stock is a POST to this same address: only the confirmation
  // carries the team id, so only its answer is lost (docs/lessons-learned.md,
  // L22).
  let dropped = false;
  await page.route("**/portal/basket", async (route) => {
    const request = route.request();
    const isConfirmation = (
      request.postDataBuffer()?.toString("utf8") ?? ""
    ).includes(team.id);
    if (request.method() === "POST" && isConfirmation && !dropped) {
      dropped = true;
      // Let the server run the action, then answer the browser with a
      // failure. WebKit keeps the fetched response otherwise.
      await route.fetch();
      await route.fulfill({
        status: 500,
        contentType: "text/plain",
        body: "the answer was lost",
      });
      return;
    }
    await route.continue();
  });

  await chooseTeam(page, teamName);
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();
  const lost =
    "Pas de réponse du serveur. Réessayez : la même demande ne peut pas être réservée deux fois.";
  await expect(toast(page, lost).last()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirmer la réservation" }),
  ).toBeEnabled();
  // The toast stack covers the last button on a phone (docs/lessons-learned.md,
  // L29): clear it before editing and confirming again.
  await closeToasts(page);

  // The coach edits the basket while the first request is in doubt, picks the
  // other team, then retries: the first result is shown, no second booking is
  // made, and the quantity added after the lost request stays in the basket.
  await chooseTeam(page, otherTeamName);
  await basketLines(page)
    .first()
    .getByLabel("Quantité", { exact: true })
    .fill("3");
  await expect(
    basketLines(page).first().getByLabel("Quantité", { exact: true }),
  ).toHaveValue("3");
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();

  const result = main(page).locator('[data-result="already-booked"]');
  await expect(result).toBeVisible();
  // The replayed result belongs to the first team, which the answer does not
  // carry: the card must not name the team now picked.
  await expect(result).not.toContainText(otherTeamName);
  await expect(result).not.toContainText("Pour ");
  await expect(result.locator('[data-outcome="booked"]')).toContainText(
    "Réservé : 2 pièces.",
  );
  await expect(basketLines(page)).toHaveCount(1);
  await expect(basketLines(page).first()).toContainText(label);
  await expect(
    basketLines(page).first().getByLabel("Quantité", { exact: true }),
  ).toHaveValue("1");

  const reservations = await accounts.client.reservation.findMany({
    where: { coachId: coach.id },
    include: { lines: true },
  });
  expect(reservations).toHaveLength(1);
  expect(reservations[0]?.lines).toEqual([
    expect.objectContaining({ variantId: variant.id, quantity: 2 }),
  ]);
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: variant.id },
      })
    ).availableQty,
  ).toBe(3);
});
