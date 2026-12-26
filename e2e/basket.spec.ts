// A coach fills a basket from several models and confirms it. A line with too
// little stock is not booked and stays with what is left; the other lines are
// booked and leave the basket. The same test checks that the basket survives a
// reload, stays with its account on a shared phone, and cannot be confirmed
// once booking is closed.
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import {
  type Accounts,
  addArticleToBasket,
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
  const model = await accounts.client.articleModel.create({
    data: { name, categoryId: startingCategoryIds.BOTTOM },
  });
  const created = [];
  for (const [sortOrder, variant] of variants.entries()) {
    created.push(
      await accounts.client.variant.create({
        data: {
          articleModelId: model.id,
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
  await addArticleToBasket(page, label, quantity);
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
  // From an article's focused screen the tab bar is hidden: its own link is the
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
    { label: shortLabel, sizeValue: "5", totalQty: 5, availableQty: 5 },
    { label: enoughLabel, sizeValue: "10", totalQty: 5, availableQty: 5 },
  ]);
  const [short, enough] = variants;
  if (!short || !enough) {
    throw new Error("the test model needs two sizes");
  }

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, shortLabel, 3);
  await addFromModel(page, model.id, modelName, enoughLabel, 2);
  // The screen would not let 3 in when only 2 are left: the short line comes
  // from the stock dropping after the line was added.
  await accounts.client.variant.update({
    where: { id: short.id },
    data: { availableQty: 2 },
  });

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
  // While the stock is unknown the line is neither blocked nor rewritten.
  const unknownEnough = basketLines(page).filter({ hasText: enoughLabel });
  await expect(
    unknownEnough.getByLabel("Quantité", { exact: true }),
  ).toHaveValue("2");
  await expect(
    unknownEnough.getByRole("button", { name: "Augmenter la quantité" }),
  ).toBeEnabled();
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
  // An over-stock line is not rewritten by itself, and can only go down.
  const overStock = basketLines(page).filter({ hasText: shortLabel });
  await expect(overStock.getByLabel("Quantité", { exact: true })).toHaveValue(
    "3",
  );
  await expect(
    overStock.getByRole("button", { name: "Augmenter la quantité" }),
  ).toBeDisabled();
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
  await expect(
    result.getByRole("link", { name: "Voir mes réservations" }),
  ).toBeVisible();
  await expect(
    result.getByRole("button", { name: "Vérifier le panier" }),
  ).toHaveCount(0);

  // The booked line left; the short one stayed with what was left.
  await expect(basketLines(page)).toHaveCount(1);
  const remaining = basketLines(page).first();
  await expect(remaining).toContainText(shortLabel);
  await expect(remaining.getByLabel("Quantité", { exact: true })).toHaveValue(
    "2",
  );
  await expect(remaining).not.toContainText(enoughLabel);
  await expectNoSidewaysScroll(page);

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

test("no team is chosen by default, and confirming without one asks for it", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Tutus choix équipe ${token}`;
  const teamName = `Poussines — choix ${token}`;
  const label = "7 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model } = await createModel(accounts, modelName, [
    { label, sizeValue: "7", totalQty: 5, availableQty: 5 },
  ]);

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, label, 1);
  await openBasket(page);

  const group = main(page).getByRole("group", {
    name: "Pour quelle équipe ?",
  });
  const radio = group.getByRole("radio", { name: teamName, exact: true });
  const confirm = page.getByRole("button", {
    name: "Confirmer la réservation",
  });

  // A single team is not chosen for the coach, and the button stays enabled so
  // a tap can explain what is missing.
  await expect(radio).not.toBeChecked();
  await expect(radio).toHaveAttribute("aria-checked", "false");
  await expect(confirm).toBeEnabled();
  await expect(
    main(page).locator("[data-team-ring], [data-team-dot]"),
  ).toHaveCount(0);

  await confirm.click();
  const message = "Choisissez l’équipe pour laquelle vous réservez.";
  await expect(toast(page, message).last()).toBeVisible();
  await expect(group.getByText(message, { exact: true })).toBeVisible();
  await expect(group).toHaveAttribute("aria-invalid", "true");
  const describedBy = await group.getAttribute("aria-describedby");
  if (!describedBy) {
    throw new Error("the team group must describe its error");
  }
  await expect(group.locator(`[id="${describedBy}"]`)).toHaveText(message);
  await expect(group).toBeFocused();
  expect(
    await accounts.client.reservation.count({ where: { coachId: coach.id } }),
  ).toBe(0);

  // A repeat tap with the same message moves focus back to the group again.
  await confirm.focus();
  await expect(confirm).toBeFocused();
  await confirm.click();
  await expect(group).toBeFocused();

  // Choosing a team clears the error at once and marks the chip with a thicker
  // border, on a phone and on a computer.
  await chooseTeam(page, teamName);
  await expect(group.getByText(message, { exact: true })).toHaveCount(0);
  await expect(group).not.toHaveAttribute("aria-invalid");
  await expect(radio).toHaveAttribute("aria-checked", "true");
  const chosenLabel = radio.locator("xpath=ancestor::label[1]");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() =>
        chosenLabel.evaluate(
          (element) => getComputedStyle(element).borderTopWidth,
        ),
      )
      .toBe("2px");
  }

  // A valid stored team is kept on the next load, and confirming books for it.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await expect(heading(page, "Panier")).toBeVisible();
  await expect(radio).toBeChecked();
  await confirm.click();
  await expect(main(page).locator('[data-result="booked"]')).toBeVisible();
  const reservations = await accounts.client.reservation.findMany({
    where: { coachId: coach.id },
  });
  expect(reservations).toHaveLength(1);
  expect(reservations[0]?.teamName).toBe(teamName);
});

test("the article and basket screens stop at the stock", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Tuniques du gala ${token}`;
  const cappedLabel = "6 ans";
  const fullLabel = "9 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  const { model, variants } = await createModel(accounts, modelName, [
    { label: cappedLabel, sizeValue: "6", totalQty: 3, availableQty: 3 },
    { label: fullLabel, sizeValue: "9", totalQty: 2, availableQty: 2 },
  ]);
  const [capped, full] = variants;
  if (!capped || !full) {
    throw new Error("the test model needs two sizes");
  }

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, fullLabel, 1);

  // One piece still fits: the field stops at it, by typing and by the button.
  const quantity = main(page).getByLabel("Quantité");
  await expect(quantity).toHaveValue("1");
  await expect(
    main(page).getByRole("button", { name: "Ajouter un" }),
  ).toBeDisabled();
  await quantity.fill("5");
  await quantity.blur();
  await expect(quantity).toHaveValue("1");
  // The screen says why the typed number was lowered, and what the basket
  // already holds for this size.
  await expect(
    toast(page, "Quantité ramenée à 1 : le panier en contient déjà 1.").last(),
  ).toBeVisible();

  // Adding the last piece disables adding and says why.
  await closeToasts(page);
  await main(page).getByRole("button", { name: "Ajouter au panier" }).click();
  await expect(
    toast(page, `Ajouté au panier : ${fullLabel} × 1.`).last(),
  ).toBeVisible();
  await expect(
    main(page).getByText(
      "Tout le stock disponible de cette taille est déjà dans le panier.",
    ),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Ajouter au panier" }),
  ).toBeDisabled();
  await expect(quantity).toBeDisabled();

  // Another size still has room, for the basket's own cap.
  await addFromModel(page, model.id, modelName, cappedLabel, 1);
  await openBasket(page);

  const cappedLine = basketLines(page).filter({ hasText: cappedLabel });
  await expect(cappedLine.getByText("3 disponibles")).toBeVisible();
  const cappedQuantity = cappedLine.getByLabel("Quantité", { exact: true });
  await cappedQuantity.fill("5");
  await expect(cappedQuantity).toHaveValue("3");
  await expect(
    toast(page, "Quantité ramenée à 3 : il n’en reste que 3.").last(),
  ).toBeVisible();
  // Typing each digit of 500 lowers the field again each time, but the warning
  // is replaced rather than stacked three times.
  await closeToasts(page);
  await cappedQuantity.fill("");
  await cappedQuantity.pressSequentially("500");
  await expect(
    toast(page, "Quantité ramenée à 3 : il n’en reste que 3."),
  ).toHaveCount(1);
  await expect(
    cappedLine.getByRole("button", { name: "Augmenter la quantité" }),
  ).toBeDisabled();
  // The line at its stock cannot grow either.
  const fullLine = basketLines(page).filter({ hasText: fullLabel });
  await expect(
    fullLine.getByRole("button", { name: "Augmenter la quantité" }),
  ).toBeDisabled();

  // The stock drops after the line was added: the warning stays, the quantity
  // is not rewritten, and it can only go down.
  await accounts.client.variant.update({
    where: { id: capped.id },
    data: { availableQty: 2 },
  });
  await closeToasts(page);
  await page.reload();
  await expect(heading(page, "Panier")).toBeVisible();
  await expect(
    basketLines(page)
      .filter({ hasText: cappedLabel })
      .getByText("2 disponibles"),
  ).toBeVisible();
  const overStock = basketLines(page).filter({ hasText: cappedLabel });
  await expect(
    overStock.getByText("Vous en demandez 3, il n’en reste que 2."),
  ).toBeVisible();
  await expect(overStock.getByLabel("Quantité", { exact: true })).toHaveValue(
    "3",
  );
  await expect(
    overStock.getByRole("button", { name: "Augmenter la quantité" }),
  ).toBeDisabled();

  const overStockQuantity = overStock.getByLabel("Quantité", { exact: true });
  await overStockQuantity.fill("5");
  await expect(overStockQuantity).toHaveValue("2");
  await expect(
    toast(page, "Quantité ramenée à 2 : il n’en reste que 2.").last(),
  ).toBeVisible();
  await expect(
    overStock.getByText("Vous en demandez 3, il n’en reste que 2."),
  ).toHaveCount(0);

  // The stock drops to nothing: the line stays, can only go down, and a typed
  // number says it was lowered and that the size can be removed.
  await accounts.client.variant.update({
    where: { id: capped.id },
    data: { availableQty: 0 },
  });
  await closeToasts(page);
  await page.reload();
  await expect(heading(page, "Panier")).toBeVisible();
  const soldOutLine = basketLines(page).filter({ hasText: cappedLabel });
  await expect(soldOutLine.getByText("0 disponible")).toBeVisible();
  await expect(soldOutLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "2",
  );
  await soldOutLine.getByLabel("Quantité", { exact: true }).fill("5");
  await expect(soldOutLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "1",
  );
  await expect(
    toast(
      page,
      "Quantité ramenée à 1 : aucune pièce n’est disponible. Vous pouvez retirer cette taille.",
    ).last(),
  ).toBeVisible();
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
  const { model, variants } = await createModel(accounts, modelName, [
    { label: bookedLabel, sizeValue: "4", totalQty: 5, availableQty: 5 },
    { label: firstShortLabel, sizeValue: "6", totalQty: 5, availableQty: 5 },
    { label: secondShortLabel, sizeValue: "8", totalQty: 5, availableQty: 5 },
  ]);

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, bookedLabel, 1);
  await addFromModel(page, model.id, modelName, firstShortLabel, 3);
  await addFromModel(page, model.id, modelName, secondShortLabel, 3);
  // The screens would not let 3 in when only 2 are left: both short lines come
  // from the stock dropping after they were added.
  for (const short of variants.slice(1)) {
    await accounts.client.variant.update({
      where: { id: short.id },
      data: { availableQty: 2 },
    });
  }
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

test("the no-stock note stays clear of the phone's confirmation form", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const token = randomUUID().slice(0, 8);
  const modelName = `Justaucorps du gala ${token}`;
  const teamName = `Poussines — note ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model, variants } = await createModel(accounts, modelName, [
    { label: "8 ans", sizeValue: "8", totalQty: 5, availableQty: 5 },
    { label: "10 ans", sizeValue: "10", totalQty: 5, availableQty: 5 },
    { label: "12 ans", sizeValue: "12", totalQty: 5, availableQty: 5 },
  ]);
  const shortVariant = variants[0];
  if (!shortVariant) {
    throw new Error("the test model needs a size");
  }

  await signIn(page, coach);
  // Three lines, as a coach fills a basket: the screen is taller than the phone,
  // so a note at the end of the flow sits under the fixed form.
  await addFromModel(page, model.id, modelName, "8 ans", 2);
  for (const label of ["10 ans", "12 ans"]) {
    await addFromModel(page, model.id, modelName, label, 1);
  }
  await openBasket(page);
  await chooseTeam(page, teamName);
  // Leave one line short so a confirmation keeps it, and the note, on screen.
  await accounts.client.variant.update({
    where: { id: shortVariant.id },
    data: { availableQty: 1 },
  });
  // Reload with the team still stored: this is the screen as a coach opens it.
  await page.reload();
  await expect(heading(page, "Panier")).toBeVisible();

  const hint = main(page)
    .getByRole("note")
    .filter({ hasText: "Le panier ne réserve rien" });
  await expect(hint).toBeVisible();
  // Next.js keeps the catalogue page, with its form, hidden: name the
  // confirmation form by the button only it holds.
  const form = main(page)
    .locator("form")
    .filter({
      has: page.getByRole("button", { name: "Confirmer la réservation" }),
    });
  await expect(
    form.getByRole("button", { name: "Confirmer la réservation" }),
  ).toBeVisible();

  // Nothing has been scrolled: this is the screen as it opens. The note is fully
  // on the phone, above the form, so a coach reads it without scrolling.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const hintBox = await hint.boundingBox();
  const formBox = await form.boundingBox();
  if (!hintBox || !formBox) {
    throw new Error("the note and the form must both have a box");
  }
  expect(hintBox.y).toBeGreaterThanOrEqual(0);
  expect(hintBox.y + hintBox.height).toBeLessThanOrEqual(formBox.y);

  // A computer keeps the two-column layout: the note stays in the side panel
  // under the form, with no gap reserved for a phone's tab bar.
  await page.setViewportSize({ width: 1280, height: 900 });
  const wideHint = await hint.boundingBox();
  const wideForm = await form.boundingBox();
  if (!wideHint || !wideForm) {
    throw new Error("the note and the form must both have a box");
  }
  expect(wideHint.y).toBeGreaterThanOrEqual(wideForm.y + wideForm.height);
  const rowGap = await hint.evaluate((element) => {
    const parent = element.parentElement;
    if (!parent) {
      throw new Error("the note must sit in the side panel");
    }
    return Number.parseFloat(getComputedStyle(parent).rowGap);
  });
  expect(wideHint.y - (wideForm.y + wideForm.height)).toBeLessThanOrEqual(
    rowGap + 1,
  );

  // After a confirmation the form is gone but the note still sits under the
  // picker on a phone, ahead of the lines.
  await page.setViewportSize({ width: 390, height: 844 });
  await closeToasts(page);
  await form.getByRole("button", { name: "Confirmer la réservation" }).click();
  await expect(main(page).locator('[data-result="booked"]')).toBeVisible();
  await expect(hint).toBeVisible();
  const pickerBox = await main(page)
    .getByRole("group", { name: "Pour quelle équipe ?" })
    .boundingBox();
  const doneHintBox = await hint.boundingBox();
  if (!pickerBox || !doneHintBox) {
    throw new Error("the picker and the note must both have a box");
  }
  expect(doneHintBox.y).toBeGreaterThanOrEqual(pickerBox.y + pickerBox.height);
});

test("a size added in another tab appears on the open basket and survives an edit", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Chemises du gala ${token}`;
  const firstLabel = "5 ans";
  const secondLabel = "9 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  const { model } = await createModel(accounts, modelName, [
    { label: firstLabel, sizeValue: "5", totalQty: 5, availableQty: 5 },
    { label: secondLabel, sizeValue: "9", totalQty: 5, availableQty: 5 },
  ]);

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, firstLabel, 1);
  await openBasket(page);
  const firstLine = basketLines(page).filter({ hasText: firstLabel });
  await expect(firstLine.getByText("5 disponibles")).toBeVisible();

  // A second tab of the same phone adds another size to the same account.
  const otherTab = await page.context().newPage();
  await addFromModel(otherTab, model.id, modelName, secondLabel, 2);

  // The open basket shows the new size and reads its stock, without a reload.
  await expect(basketLines(page)).toHaveCount(2);
  const addedLine = basketLines(page).filter({ hasText: secondLabel });
  await expect(addedLine).toContainText(modelName);
  await expect(addedLine.getByText("5 disponibles")).toBeVisible();
  await expect(addedLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "2",
  );

  // Changing a quantity here must keep what the other tab added.
  await firstLine
    .getByRole("button", { name: "Augmenter la quantité" })
    .click();
  await expect(firstLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "2",
  );
  await expect(addedLine).toBeVisible();
  await expect(addedLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "2",
  );

  await page.reload();
  await expect(heading(page, "Panier")).toBeVisible();
  await expect(basketLines(page)).toHaveCount(2);
  await expect(
    basketLines(page)
      .filter({ hasText: firstLabel })
      .getByLabel("Quantité", { exact: true }),
  ).toHaveValue("2");
  await expect(
    basketLines(page)
      .filter({ hasText: secondLabel })
      .getByLabel("Quantité", { exact: true }),
  ).toHaveValue("2");
  await otherTab.close();
});

test("a stale team list does not make two open basket tabs rewrite each other", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Foulards du gala ${token}`;
  const teamName = `Poussines — équipes ${token}`;
  const otherTeamName = `Poussines — autre ${token}`;
  const label = "6 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  const firstTeam = await accounts.newTeam({
    name: teamName,
    coachIds: [coach.id],
  });
  await openBookingWindow(accounts);
  const { model } = await createModel(accounts, modelName, [
    { label, sizeValue: "6", totalQty: 5, availableQty: 5 },
  ]);
  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, label, 1);
  await openBasket(page);
  const teamRadio = main(page).getByRole("radio", {
    name: teamName,
    exact: true,
  });
  await expect(teamRadio).not.toBeChecked();
  await chooseTeam(page, teamName);

  // Count every write to the stored basket in each tab from here.
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    let writes = 0;
    (window as unknown as { basketWrites: () => number }).basketWrites = () =>
      writes;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("basket:v1:")) {
        writes += 1;
      }
      return original.call(this, key, value);
    };
  });

  // The account's teams change while this tab still has its old list.
  await accounts.client.team.update({
    where: { id: firstTeam.id },
    data: { coaches: { disconnect: { id: coach.id } } },
  });
  await accounts.newTeam({ name: otherTeamName, coachIds: [coach.id] });

  const otherTab = await page.context().newPage();
  await otherTab.addInitScript(() => {
    const original = Storage.prototype.setItem;
    let writes = 0;
    (window as unknown as { basketWrites: () => number }).basketWrites = () =>
      writes;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("basket:v1:")) {
        writes += 1;
      }
      return original.call(this, key, value);
    };
  });
  await otherTab.goto("/portal/basket");
  const otherMain = otherTab.getByRole("main");
  await expect(
    otherMain.getByRole("heading", { level: 1, name: "Panier" }),
  ).toBeVisible();
  await expect(
    otherMain.getByText(
      "Cette équipe n’est plus disponible. Choisissez une autre équipe.",
    ),
  ).toBeVisible();
  // The stale tab drops its team with the cleared basket, without writing back.
  await expect(teamRadio).not.toBeChecked();
  await page.waitForTimeout(300);
  const firstWrites = await page.evaluate(() =>
    (window as unknown as { basketWrites: () => number }).basketWrites(),
  );
  const otherWrites = await otherTab.evaluate(() =>
    (window as unknown as { basketWrites: () => number }).basketWrites(),
  );
  expect(otherWrites).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(() =>
      (window as unknown as { basketWrites: () => number }).basketWrites(),
    ),
  ).toBe(firstWrites);
  expect(
    await otherTab.evaluate(() =>
      (window as unknown as { basketWrites: () => number }).basketWrites(),
    ),
  ).toBe(otherWrites);
  await otherTab.close();
});

test("a change saved by another tab while confirming keeps the retry's submission id", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Capelines du gala ${token}`;
  const firstLabel = "6 ans";
  const secondLabel = "8 ans";
  const teamName = `Poussines — envoi ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  const team = await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const { model, variants } = await createModel(accounts, modelName, [
    { label: firstLabel, sizeValue: "6", totalQty: 5, availableQty: 5 },
    { label: secondLabel, sizeValue: "8", totalQty: 5, availableQty: 5 },
  ]);
  const firstVariant = variants[0];
  const secondVariant = variants[1];
  if (!firstVariant || !secondVariant) {
    throw new Error("the test model needs two sizes");
  }

  await signIn(page, coach);
  await addFromModel(page, model.id, modelName, firstLabel, 1);
  await openBasket(page);
  await chooseTeam(page, teamName);

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let heldSignal!: () => void;
  const requestHeld = new Promise<void>((resolve) => {
    heldSignal = resolve;
  });
  let confirmations = 0;
  await page.route("**/portal/basket", async (route) => {
    const request = route.request();
    const body = request.postDataBuffer()?.toString("utf8") ?? "";
    if (request.method() === "POST" && body.includes(team.id)) {
      confirmations += 1;
      if (confirmations === 1) {
        heldSignal();
        await held;
        await route.fetch();
        await route.fulfill({
          status: 500,
          contentType: "text/plain",
          body: "the answer was lost",
        });
        return;
      }
    }
    await route.continue();
  });

  await page.getByRole("button", { name: "Confirmer la réservation" }).click();
  await requestHeld;
  const basketKey = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) =>
      name.startsWith("basket:v1:"),
    );
    if (!key) {
      throw new Error("the basket key must be stored");
    }
    return key;
  });
  const submitted = await page.evaluate((key) => {
    const value = localStorage.getItem(key);
    if (!value) {
      throw new Error("the basket must be stored");
    }
    return JSON.parse(value) as { submissionId: string | null };
  }, basketKey);
  const submissionId = submitted.submissionId;
  if (!submissionId) {
    throw new Error("the confirmation id must be stored");
  }

  // Another tab saves the basket with an added line, without the id.
  const otherTab = await page.context().newPage();
  await otherTab.goto("/portal/catalogue");
  await otherTab.evaluate(
    ({ key, value }) => localStorage.setItem(key, value),
    {
      key: basketKey,
      value: JSON.stringify({
        lines: [
          {
            variantId: firstVariant.id,
            articleModelName: modelName,
            label: firstLabel,
            quantity: 1,
          },
          {
            variantId: secondVariant.id,
            articleModelName: modelName,
            label: secondLabel,
            quantity: 2,
          },
        ],
        teamId: team.id,
        submissionId: null,
      }),
    },
  );
  // The open tab ignores that storage event while the request is in flight.
  await page.waitForTimeout(100);
  await expect(basketLines(page)).toHaveCount(1);
  release();

  const lost =
    "Pas de réponse du serveur. Réessayez : la même demande ne peut pas être réservée deux fois.";
  await expect(toast(page, lost).last()).toBeVisible();
  // Once the request ends it catches up with the other tab, keeping the id.
  await expect(basketLines(page)).toHaveCount(2);
  await expect
    .poll(() =>
      page.evaluate((key) => {
        const value = localStorage.getItem(key);
        if (!value) {
          return null;
        }
        return (JSON.parse(value) as { submissionId: string | null })
          .submissionId;
      }, basketKey),
    )
    .toBe(submissionId);
  await expect(
    page.getByRole("button", { name: "Confirmer la réservation" }),
  ).toBeEnabled();
  await closeToasts(page);
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();
  await expect(
    main(page).locator('[data-result="already-booked"]'),
  ).toBeVisible();
  const reservations = await accounts.client.reservation.findMany({
    where: { coachId: coach.id },
    include: { lines: true },
  });
  expect(reservations).toHaveLength(1);
  await expect(basketLines(page)).toHaveCount(1);
  await otherTab.close();
});

test("a one-size article is ready to add and a several-sizes article asks for a size", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const oneSizeName = `Tutus une taille ${token}`;
  const severalName = `Tutus plusieurs tailles ${token}`;
  const oneSizeLabel = "8 ans";
  const severalLabel = "10 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  await createModel(accounts, oneSizeName, [
    { label: oneSizeLabel, sizeValue: "8", totalQty: 3, availableQty: 3 },
  ]);
  const { model: severalModel } = await createModel(accounts, severalName, [
    { label: "6 ans", sizeValue: "6", totalQty: 3, availableQty: 3 },
    { label: severalLabel, sizeValue: "10", totalQty: 3, availableQty: 3 },
  ]);
  if (!severalModel) {
    throw new Error("the several-sizes model must exist");
  }
  await signIn(page, coach);
  const viewport = page.viewportSize();
  const phone = (viewport?.width ?? 0) < 1024;
  const storedLineCount = () =>
    page.evaluate(() => {
      let count = 0;
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        const value = key?.startsWith("basket:v1:")
          ? localStorage.getItem(key)
          : null;
        if (!value) {
          continue;
        }
        const parsed = JSON.parse(value) as { lines?: unknown[] };
        count += parsed.lines?.length ?? 0;
      }
      return count;
    });

  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(
    main(page).getByText("2 articles", { exact: true }),
  ).toBeVisible();
  await main(page).getByRole("link").filter({ hasText: oneSizeName }).click();
  await expect(heading(page, oneSizeName)).toBeVisible();

  // The only size is already chosen, on the server render too: the stock line
  // and the phone bar read it at once, and adding needs no size tap.
  const onlySize = main(page).getByRole("button", {
    name: `Taille ${oneSizeLabel}`,
    exact: true,
  });
  await expect(onlySize).toHaveAttribute("aria-pressed", "true");
  const sizeRegion = () => main(page).getByRole("region", { name: "Taille" });
  await expect(
    sizeRegion().getByText("3 disponibles").filter({ visible: true }),
  ).toBeVisible();
  await expect(
    sizeRegion().getByText(`en ${oneSizeLabel}`).filter({ visible: true }),
  ).toBeVisible();
  if (phone) {
    await expect(
      main(page).getByText(`Taille ${oneSizeLabel}`).filter({ visible: true }),
    ).toBeVisible();
  }
  await main(page)
    .getByRole("button", { name: "Ajouter au panier", exact: true })
    .click();
  await expect(
    toast(page, `Ajouté au panier : ${oneSizeLabel} × 1.`).last(),
  ).toBeVisible();
  await expect.poll(storedLineCount).toBe(1);
  await closeToasts(page);
  await openBasket(page);
  const oneSizeLine = basketLines(page).filter({ hasText: oneSizeLabel });
  await expect(oneSizeLine).toHaveCount(1);
  await expect(oneSizeLine).toContainText(oneSizeName);
  await expect(oneSizeLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "1",
  );

  // An article with several sizes chooses none for the coach: the quantity
  // buttons and the add button explain what is missing instead of sitting
  // disabled, and change neither the quantity nor the basket.
  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(
    main(page).getByText("2 articles", { exact: true }),
  ).toBeVisible();
  await main(page).getByRole("link").filter({ hasText: severalName }).click();
  await expect(heading(page, severalName)).toBeVisible();
  const severalSize = main(page).getByRole("button", {
    name: `Taille ${severalLabel}`,
    exact: true,
  });
  const alert = main(page).getByRole("alert");
  const quantityField = main(page).getByLabel("Quantité");
  const prompt = "Choisissez une taille.";
  await expect(severalSize).toHaveAttribute("aria-pressed", "false");
  await expect(
    main(page).getByRole("button", { name: "Retirer un", exact: true }),
  ).toBeEnabled();
  await expect(
    main(page).getByRole("button", { name: "Ajouter un", exact: true }),
  ).toBeEnabled();
  await expect(
    main(page).getByRole("button", { name: "Ajouter au panier", exact: true }),
  ).toBeEnabled();
  await expect(quantityField).toBeDisabled();

  const expectPrompt = async () => {
    await expect(toast(page, prompt).last()).toBeVisible();
    await expect(alert).toHaveText(prompt);
    await expect(severalSize).toHaveAttribute("aria-invalid", "true");
    await expect(severalSize).toHaveAttribute(
      "aria-describedby",
      "article-sizes-error",
    );
    await expect
      .poll(() =>
        severalSize.evaluate((element) => getComputedStyle(element).boxShadow),
      )
      .not.toBe("none");
    await expect(quantityField).toHaveValue("1");
    expect(await storedLineCount()).toBe(1);
  };

  await main(page)
    .getByRole("button", { name: "Ajouter un", exact: true })
    .click();
  await expectPrompt();
  await closeToasts(page);
  await main(page)
    .getByRole("button", { name: "Retirer un", exact: true })
    .click();
  await expectPrompt();
  await closeToasts(page);

  if (phone) {
    // On a phone, a tap on the bottom add bar scrolls the size section back
    // into view when it sits off screen.
    const section = sizeRegion();
    await page.setViewportSize({ width: 390, height: 480 });
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    const offScreen = () =>
      section.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return box.top < 0 || box.bottom > window.innerHeight;
      });
    await expect.poll(offScreen).toBe(true);
    await main(page)
      .getByRole("button", { name: "Ajouter au panier", exact: true })
      .click();
    await expectPrompt();
    await expect.poll(offScreen).toBe(false);
    if (viewport) {
      await page.setViewportSize(viewport);
    }
    await closeToasts(page);
  } else {
    await main(page)
      .getByRole("button", { name: "Ajouter au panier", exact: true })
      .click();
    await expectPrompt();
    await closeToasts(page);
  }

  // Choosing a size clears the prompt and its marking, then adding works.
  await severalSize.click();
  await expect(severalSize).toHaveAttribute("aria-pressed", "true");
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  await expect(severalSize).not.toHaveAttribute("aria-invalid", "true");
  await expect(severalSize).not.toHaveAttribute(
    "aria-describedby",
    "article-sizes-error",
  );
  await main(page)
    .getByRole("button", { name: "Ajouter au panier", exact: true })
    .click();
  await expect(
    toast(page, `Ajouté au panier : ${severalLabel} × 1.`).last(),
  ).toBeVisible();
  await expect.poll(storedLineCount).toBe(2);
  await closeToasts(page);
  await openBasket(page);
  await expect(basketLines(page)).toHaveCount(2);
  const severalLine = basketLines(page).filter({ hasText: severalLabel });
  await expect(severalLine).toContainText(severalName);
  await expect(severalLine.getByLabel("Quantité", { exact: true })).toHaveValue(
    "1",
  );
});

test("an article counted by colour is booked in one colour, and the label names it", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  // No file behind it: the test reads which photo the basket line asks for.
  const photoKey = randomUUID();
  const modelName = `Chouchous ${token}`;
  const teamName = `Poussines — chouchous ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  await openBookingWindow(accounts);
  const model = await accounts.client.articleModel.create({
    data: {
      name: modelName,
      categoryId: startingCategoryIds.BOTTOM,
      stockByColour: true,
      photoKey,
    },
  });
  const colours = await accounts.client.colour.findMany({
    where: { name: { in: ["Rouge", "Bleu"] } },
  });
  await accounts.client.articleModelColour.createMany({
    data: colours.map(({ id }) => ({ articleModelId: model.id, colourId: id })),
  });
  const [red, blue] = ["Rouge", "Bleu"].map((name) => {
    const found = colours.find((colour) => colour.name === name);
    if (!found) {
      throw new Error(`the colour ${name} is missing`);
    }
    return found.id;
  });
  const lines = [];
  for (const [sortOrder, colourId] of [red, blue].entries()) {
    lines.push(
      await accounts.client.variant.create({
        data: {
          articleModelId: model.id,
          colourId,
          sizeValue: "10",
          sizeType: "AGE",
          sortOrder,
          totalQty: 3,
          availableQty: 3,
        },
      }),
    );
  }

  await signIn(page, coach);
  // The colour is chosen first, then the size, which names only the size.
  await page.goto(`/portal/catalogue/${model.id}`);
  await expect(heading(page, modelName)).toBeVisible();
  await page
    .getByRole("button", { name: "Couleur Rouge", exact: true })
    .click();
  await addArticleToBasket(page, "10 ans", 2);
  await expect(
    toast(page, "Ajouté au panier : 10 ans · Rouge × 2.").last(),
  ).toBeVisible();
  await openBasket(page);
  await expect(basketLines(page)).toHaveCount(1);
  await expect(basketLines(page).first()).toContainText("10 ans · Rouge");
  await expect(basketLines(page).first()).not.toContainText("Bleu");
  await expect(basketLines(page).first().locator("img")).toHaveAttribute(
    "src",
    `/api/photos/${photoKey}/thumb`,
  );

  await chooseTeam(page, teamName);
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();
  const result = main(page).locator('[data-result="booked"]');
  await expect(result.locator('[data-outcome="booked"]')).toContainText(
    "10 ans · Rouge",
  );

  // Only the red line lost stock.
  const [redLine, blueLine] = await Promise.all(
    lines.map(({ id }) =>
      accounts.client.variant.findUniqueOrThrow({ where: { id } }),
    ),
  );
  expect(redLine?.availableQty).toBe(1);
  expect(blueLine?.availableQty).toBe(3);

  await page.goto("/portal/reservations");
  await expect(main(page)).toContainText("10 ans · Rouge");
});
