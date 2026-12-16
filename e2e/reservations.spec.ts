// A coach checks their own reservations on a phone and on a computer: the two
// tabs with their counts, a page per tab, changing a line's quantity,
// removing a line, cancelling, and that another coach's reservations are not
// here. There is no search (docs/DECISIONS.md, 060), but an old address that
// carries one still works. Cancelling, removing and lowering still work once
// booking is closed; a raise needs it open (docs/DECISIONS.md, 010 and 062).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import {
  type Accounts,
  appUrl,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  reservationsLink,
  signIn,
  signOut,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Mes réservations" });
const cards = (page: Page) =>
  main(page).locator("[data-reservation]").filter({ visible: true });
const cardOf = (page: Page, teamName: string) =>
  cards(page).filter({ hasText: teamName });
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");

// The line editor and the removal question each hold a button named
// « Retirer la ligne »: each panel is addressed by its own title, so the one
// closing never answers for the other (docs/lessons-learned.md, L45).
const editDialog = (page: Page) =>
  dialog(page).filter({ hasText: "Modifier la ligne" });
const questionDialog = (page: Page) =>
  dialog(page).filter({ hasText: "Retirer cette ligne ?" });

// A computer shows one reservation's detail beside the list; choosing a
// summary card is what a phone already shows in full.
async function selectCard(page: Page, teamName: string) {
  await cardOf(page, teamName).locator("[data-summary]").click();
}

function modifyButton(
  page: Page,
  teamName: string,
  modelName: string,
  label: string,
) {
  return page.getByRole("button", {
    name: `Modifier « ${modelName} — taille ${label} » de l’équipe ${teamName}`,
  });
}

function cancelButton(page: Page, teamName: string) {
  return page.getByRole("button", {
    name: `Annuler la réservation de l’équipe ${teamName}`,
  });
}

const currentTab = (page: Page) =>
  page.getByRole("link", { name: /^En cours,/ });
const pastTab = (page: Page) => page.getByRole("link", { name: /^Terminées,/ });

// Booking has been over for an hour: the coach can still free what they hold.
async function closeBooking(accounts: Accounts) {
  const now = Date.now();
  await accounts.client.bookingWindow.upsert({
    where: { id: 1 },
    update: {
      opensAt: new Date(now - 7_200_000),
      closesAt: new Date(now - 3_600_000),
      closedAt: null,
    },
    create: {
      id: 1,
      opensAt: new Date(now - 7_200_000),
      closesAt: new Date(now - 3_600_000),
    },
  });
}

// A reservation holding stock, as a confirmation leaves it.
async function bookFor(
  accounts: Accounts,
  coachId: string,
  teamName: string,
  lines: { variantId: string; quantity: number }[],
) {
  const team = await accounts.newTeam({ name: teamName, coachIds: [coachId] });
  const reservation = await accounts.client.reservation.create({
    data: {
      coachId,
      teamId: team.id,
      teamName,
      submissionId: randomUUID(),
      confirmationResult: { lines: [] },
      lines: { create: lines },
    },
  });
  for (const { variantId, quantity } of lines) {
    await accounts.client.variant.update({
      where: { id: variantId },
      data: { availableQty: { decrement: quantity } },
    });
  }
  return reservation;
}

async function openReservations(page: Page) {
  await closeToasts(page);
  await reservationsLink(page).click();
  await expect(heading(page)).toBeVisible();
}

test("a coach removes a line and cancels a reservation, even once booking is closed", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Jupes du gala ${token}`;
  const teamOne = `Poussines une ${token}`;
  const teamTwo = `Poussines deux ${token}`;
  const shortLabel = "5 ans";
  const longLabel = "10 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  await closeBooking(accounts);
  const model = await accounts.client.costumeModel.create({
    data: { name: modelName, categoryId: startingCategoryIds.BOTTOM },
  });
  const short = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      sizeValue: "5",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 6,
      availableQty: 6,
    },
  });
  const long = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      sizeValue: "10",
      sizeType: "AGE",
      sortOrder: 1,
      totalQty: 6,
      availableQty: 6,
    },
  });
  // Two reservations: one with two lines, one with a single line.
  const first = await bookFor(accounts, coach.id, teamOne, [
    { variantId: short.id, quantity: 2 },
    { variantId: long.id, quantity: 3 },
  ]);
  await bookFor(accounts, coach.id, teamTwo, [
    { variantId: long.id, quantity: 1 },
  ]);

  await signIn(page, coach);
  await openReservations(page);
  await expect(cards(page)).toHaveCount(2);
  await expect(currentTab(page)).toHaveAttribute("aria-current", "page");
  await expect(currentTab(page)).toContainText("2");
  await expect(pastTab(page)).toContainText("0");
  const one = cardOf(page, teamOne);
  const two = cardOf(page, teamTwo);
  await expect(one).toHaveAttribute("data-status", "RESERVED");
  await expect(two).toHaveAttribute("data-status", "RESERVED");
  await expect(one).toContainText("Réservée le");
  await expectNoSidewaysScroll(page);

  // Removing a line asks first, and the refusal leaves everything as it was.
  await selectCard(page, teamOne);
  const editShort = modifyButton(page, teamOne, modelName, shortLabel);
  await editShort.click();
  const editor = editDialog(page);
  await expect(editor.getByLabel("Quantité", { exact: true })).toHaveValue("2");
  await editor
    .getByRole("button", { name: "Retirer la ligne", exact: true })
    .click();
  const question = questionDialog(page);
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Garder" }).click();
  await expect(question).toBeHidden();
  await expect(editor).toBeHidden();
  await expect(editShort).toBeVisible();

  // The line leaves, its stock comes back, and it stays in the history.
  await editShort.click();
  await editDialog(page)
    .getByRole("button", { name: "Retirer la ligne", exact: true })
    .click();
  await questionDialog(page)
    .getByRole("button", { name: "Retirer la ligne" })
    .click();
  await expect(dialog(page)).toBeHidden();
  await expect(
    toast(page, "Ligne retirée. La quantité redevient disponible.").last(),
  ).toBeVisible();
  // A toast never leaves on its own in the test browser, and on a phone it now
  // sits above the tab bar, over the cards' buttons: close it before the next
  // click (docs/lessons-learned.md, L29).
  await closeToasts(page);
  await expect(
    one.locator(`li[data-line]`).filter({ hasText: shortLabel }),
  ).toHaveAttribute("data-removed", "true");
  await expect(modifyButton(page, teamOne, modelName, shortLabel)).toHaveCount(
    0,
  );
  await expect(one).toHaveAttribute("data-status", "RESERVED");
  // An action's refresh remounts the list (list-pages.tsx): the detail panel
  // must stay on the reservation the coach was working on, not jump back to
  // the first. A phone has no detail panel, so it has no selection to keep.
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await expect(one.locator("[data-summary]")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(main(page).locator("[data-reservation-detail]")).toContainText(
      teamOne,
    );
  }
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: short.id },
      })
    ).availableQty,
  ).toBe(6);

  // Cancelling the other reservation asks too, and works while booking is
  // closed. It leaves the current tab and joins the closed one.
  await selectCard(page, teamTwo);
  await cancelButton(page, teamTwo).click();
  await dialog(page)
    .getByRole("button", { name: "Annuler la réservation" })
    .click();
  await expect(dialog(page)).toBeHidden();
  await expect(
    toast(page, "Réservation annulée. Le stock redevient disponible.").last(),
  ).toBeVisible();
  await closeToasts(page);
  await expect(cards(page)).toHaveCount(1);
  await expect(currentTab(page)).toContainText("1");
  await expect(pastTab(page)).toContainText("1");

  await pastTab(page).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("tab"))
    .toBe("past");
  await expect(pastTab(page)).toHaveAttribute("aria-current", "page");
  await expect(cards(page)).toHaveCount(1);
  await expect(cardOf(page, teamTwo)).toHaveAttribute(
    "data-status",
    "CANCELLED",
  );
  await expect(cardOf(page, teamTwo)).toContainText("Annulée le");

  await currentTab(page).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("tab"))
    .toBeNull();
  await expect(cards(page)).toHaveCount(1);

  // Removing the last open line cancels the reservation with it.
  await selectCard(page, teamOne);
  await modifyButton(page, teamOne, modelName, longLabel).click();
  await editDialog(page)
    .getByRole("button", { name: "Retirer la ligne", exact: true })
    .click();
  await questionDialog(page)
    .getByRole("button", { name: "Retirer la ligne" })
    .click();
  await expect(
    toast(
      page,
      "Ligne retirée : la réservation n’a plus de ligne et est annulée.",
    ).last(),
  ).toBeVisible();
  await closeToasts(page);
  await expect(cards(page)).toHaveCount(0);
  await expect(
    main(page)
      .getByText("Aucune réservation en cours.", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  await expectNoSidewaysScroll(page);

  await pastTab(page).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(cardOf(page, teamOne)).toHaveAttribute(
    "data-status",
    "CANCELLED",
  );

  // The history keeps both reservations with their lines, and the stock is
  // whole again.
  const reservations = await accounts.client.reservation.findMany({
    where: { coachId: coach.id },
    include: { lines: true },
  });
  expect(reservations).toHaveLength(2);
  for (const reservation of reservations) {
    expect(reservation.status).toBe("CANCELLED");
    expect(reservation.cancelledAt).not.toBeNull();
    if (reservation.id === first.id) {
      expect(reservation.lines).toHaveLength(2);
      for (const line of reservation.lines) {
        expect(line.removedAt).toEqual(expect.any(Date));
      }
    } else {
      expect(reservation.lines).toHaveLength(1);
      // The cancelled reservation's line was never removed: cancelling does
      // not rewrite history (docs/DECISIONS.md, 010).
      expect(reservation.lines[0]?.removedAt).toBeNull();
    }
  }
  for (const variant of [short, long]) {
    expect(
      (
        await accounts.client.variant.findUniqueOrThrow({
          where: { id: variant.id },
        })
      ).availableQty,
    ).toBe(6);
  }
});

// A tap that lands before hydration is dropped: the summary and the trigger
// are disabled in the server's HTML and only once React handles events do they
// select the reservation and open the question (docs/lessons-learned.md, L35).
test("the reservation controls wait for hydration", async ({
  page,
  accounts,
  browser,
}) => {
  const token = randomUUID().slice(0, 8);
  const teamName = `Poussines à annuler ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  const model = await accounts.client.costumeModel.create({
    data: {
      name: `Tutus du gala ${token}`,
      categoryId: startingCategoryIds.BOTTOM,
    },
  });
  const variant = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      sizeValue: "5",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 4,
      availableQty: 4,
    },
  });
  await bookFor(accounts, coach.id, teamName, [
    { variantId: variant.id, quantity: 1 },
  ]);

  await signIn(page, coach);
  await openReservations(page);
  const summary = cardOf(page, teamName).locator("[data-summary]");
  await expect(summary).toBeEnabled();
  await selectCard(page, teamName);
  const trigger = cancelButton(page, teamName);
  await expect(trigger).toBeEnabled();

  // The server's HTML for a fresh load still carries the controls, disabled.
  const response = await page.request.get(
    new URL("/portal/reservations", appUrl).toString(),
  );
  expect(response.ok()).toBe(true);
  const noJs = await browser.newContext({ javaScriptEnabled: false });
  const raw = await noJs.newPage();
  await raw.setContent(await response.text());
  // Next streams the screen in a hidden segment: address the controls by their
  // attribute, since the role query only sees what is shown. The phone card
  // and the computer detail both sit in the HTML at this point.
  const rawSummary = raw
    .locator("[data-reservation]")
    .filter({ hasText: teamName })
    .locator("[data-summary]");
  await expect(rawSummary).toHaveCount(1);
  await expect(rawSummary).toBeDisabled();
  const rawTriggers = await raw
    .locator(
      `button[aria-label="Annuler la réservation de l’équipe ${teamName}"]`,
    )
    .all();
  expect(rawTriggers.length).toBeGreaterThan(0);
  for (const rawTrigger of rawTriggers) {
    await expect(rawTrigger).toBeDisabled();
  }
  await noJs.close();
});

test("a coach changes a line's quantity, and a raise outside the rules is refused with its reason", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Justaucorps du gala ${token}`;
  const teamName = `Minimes à modifier ${token}`;
  const sizeLabel = "9 ans";
  const coach = await accounts.newUser({ role: "COACH" });
  // Booking is open, so a raise can book more.
  const now = Date.now();
  await accounts.client.bookingWindow.upsert({
    where: { id: 1 },
    update: {
      opensAt: new Date(now - 60_000),
      closesAt: new Date(now + 3_600_000),
      closedAt: null,
    },
    create: {
      id: 1,
      opensAt: new Date(now - 60_000),
      closesAt: new Date(now + 3_600_000),
    },
  });
  const model = await accounts.client.costumeModel.create({
    data: { name: modelName, categoryId: startingCategoryIds.TOP },
  });
  const variant = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      sizeValue: "9",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 6,
      availableQty: 6,
    },
  });
  await bookFor(accounts, coach.id, teamName, [
    { variantId: variant.id, quantity: 2 },
  ]);

  const available = async () =>
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: variant.id },
      })
    ).availableQty;
  const line = (page: Page) =>
    cardOf(page, teamName)
      .locator("li[data-line]")
      .filter({ hasText: sizeLabel });

  await signIn(page, coach);
  await openReservations(page);
  const edit = modifyButton(page, teamName, modelName, sizeLabel);

  // Lowering by one gives the piece back, even without typing.
  await edit.click();
  const lowering = editDialog(page);
  await expect(lowering.getByLabel("Quantité", { exact: true })).toHaveValue(
    "2",
  );
  await lowering.getByRole("button", { name: "Diminuer la quantité" }).click();
  await expect(lowering.getByLabel("Quantité", { exact: true })).toHaveValue(
    "1",
  );
  await lowering
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();
  await expect(lowering).toBeHidden();
  await expect(toast(page, "Quantité mise à jour.").last()).toBeVisible();
  await closeToasts(page);
  await expect(line(page)).toContainText("×1");
  expect(await available()).toBe(5);

  // Raising by typing a number books the difference while booking is open.
  await edit.click();
  const raising = editDialog(page);
  await raising.getByLabel("Quantité", { exact: true }).fill("4");
  await raising
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();
  await expect(raising).toBeHidden();
  await expect(toast(page, "Quantité mise à jour.").last()).toBeVisible();
  await closeToasts(page);
  await expect(line(page)).toContainText("×4");
  expect(await available()).toBe(2);

  // A draft the schema refuses is never sent: typing a valid number and
  // then an invalid one must not keep the valid one waiting in the state,
  // and Enter sends nothing. Without the guard the stale number would be
  // saved (the line would leave ×4).
  await edit.click();
  const invalid = editDialog(page);
  const invalidField = invalid.getByLabel("Quantité", { exact: true });
  await invalidField.fill("5");
  await invalidField.fill("0");
  await expect(
    invalid.getByText("La quantité doit être supérieure à 0."),
  ).toBeVisible();
  const invalidSave = invalid.getByRole("button", {
    name: "Enregistrer",
    exact: true,
  });
  await expect(invalidSave).toBeDisabled();
  await invalidField.press("Enter");
  await expect(line(page)).toContainText("×4");
  expect(await available()).toBe(2);

  // A cleared field is a missing quantity, not the number 0: the schema's
  // required message shows, the same as for text a number input reports as "".
  await invalidField.fill("");
  await expect(invalid.getByText("Saisissez une quantité.")).toBeVisible();
  await expect(invalidSave).toBeDisabled();

  // A number no column can hold is the schema's own message on the field,
  // not the server's generic refusal.
  await invalidField.fill("2147483648");
  await expect(invalid.getByText("La quantité est trop grande.")).toBeVisible();
  await expect(invalidSave).toBeDisabled();
  await invalid.getByRole("button", { name: "Fermer" }).click();
  await expect(invalid).toBeHidden();
  await expect(line(page)).toContainText("×4");
  expect(await available()).toBe(2);

  // A raise beyond the stock is refused, with its reason, and nothing
  // changes: the dialog stays open and the coach closes it.
  await edit.click();
  const refused = editDialog(page);
  await refused.getByLabel("Quantité", { exact: true }).fill("7");
  await refused
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();
  await expect(
    toast(
      page,
      "Il n’y a pas assez de stock disponible pour cette taille.",
    ).last(),
  ).toBeVisible();
  await closeToasts(page);
  await refused.getByRole("button", { name: "Fermer" }).click();
  await expect(refused).toBeHidden();
  await expect(line(page)).toContainText("×4");
  expect(await available()).toBe(2);

  // Once booking is closed, a raise is refused; a lowering still works.
  await accounts.client.bookingWindow.update({
    where: { id: 1 },
    data: { closedAt: new Date() },
  });
  await edit.click();
  const closed = editDialog(page);
  await closed.getByLabel("Quantité", { exact: true }).fill("5");
  await closed
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();
  await expect(
    toast(
      page,
      "La période de réservation est fermée : la quantité ne peut plus être augmentée.",
    ).last(),
  ).toBeVisible();
  await closeToasts(page);
  await closed.getByRole("button", { name: "Fermer" }).click();
  await expect(closed).toBeHidden();

  await edit.click();
  const reopened = editDialog(page);
  await reopened.getByLabel("Quantité", { exact: true }).fill("2");
  await reopened
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();
  await expect(reopened).toBeHidden();
  await expect(toast(page, "Quantité mise à jour.").last()).toBeVisible();
  await closeToasts(page);
  await expect(line(page)).toContainText("×2");
  expect(await available()).toBe(4);
});

test("the tabs keep their counts and pages in the address", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const coach = await accounts.newUser({ role: "COACH" });
  const team = await accounts.newTeam({
    name: `Équipe onglets ${token}`,
    coachIds: [coach.id],
  });
  const statuses = [
    ...Array.from({ length: 21 }, () => "RESERVED" as const),
    ...Array.from({ length: 21 }, () => "CANCELLED" as const),
  ];
  for (const [index, status] of statuses.entries()) {
    await accounts.client.reservation.create({
      data: {
        coachId: coach.id,
        teamId: team.id,
        teamName: `Onglets ${token} ${String(index + 1).padStart(2, "0")}`,
        status,
        cancelledAt: status === "CANCELLED" ? new Date() : null,
        submissionId: randomUUID(),
        confirmationResult: { lines: [] },
      },
    });
  }

  await signIn(page, coach);
  // An address that still carries the removed search opens the full list of
  // its tab, and the screen no longer draws a search at all.
  await page.goto("/portal/reservations?q=aucune-chance");
  await expect(heading(page)).toBeVisible();
  await expect(main(page).getByRole("searchbox")).toHaveCount(0);
  await expect(currentTab(page)).toContainText("21");
  await expect(pastTab(page)).toContainText("21");
  await expect(cards(page)).toHaveCount(20);
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();

  // The current tab loads its own next page, without leaving the address.
  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect(cards(page)).toHaveCount(21);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");

  // The closed tab starts at its own first page.
  await pastTab(page).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("tab"))
    .toBe("past");
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();
  await expect(cards(page)).toHaveCount(20);
  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect(cards(page)).toHaveCount(21);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");

  // A reload rebuilds the same tab and the same loaded pages.
  await page.reload();
  await expect(pastTab(page)).toHaveAttribute("aria-current", "page");
  await expect(cards(page)).toHaveCount(21);

  // Going back to the open tab starts again at page one.
  await currentTab(page).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("tab"))
    .toBeNull();
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();
  await expect(cards(page)).toHaveCount(20);
});

test("a coach sees only their own reservations", async ({ page, accounts }) => {
  const token = randomUUID().slice(0, 8);
  const ownTeam = `Équipe perso ${token}`;
  const otherTeam = `Équipe autre ${token}`;
  const coach = await accounts.newUser({ role: "COACH" });
  const other = await accounts.newUser({ role: "COACH" });
  const admin = await accounts.newUser({ role: "ADMIN" });
  const model = await accounts.client.costumeModel.create({
    data: {
      name: `Tutus du gala ${token}`,
      categoryId: startingCategoryIds.BOTTOM,
    },
  });
  const variant = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 4,
      availableQty: 4,
    },
  });
  await bookFor(accounts, coach.id, ownTeam, [
    { variantId: variant.id, quantity: 1 },
  ]);
  await bookFor(accounts, other.id, otherTeam, [
    { variantId: variant.id, quantity: 2 },
  ]);

  await signIn(page, coach);
  await openReservations(page);
  await expect(cards(page)).toHaveCount(1);
  await expect(cardOf(page, ownTeam)).toBeVisible();
  await expect(main(page).getByText(otherTeam)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // An admin who booked nothing sees the empty list, not another coach's. The
  // home screen is kept hidden in the page with the same sentence: read the
  // one on screen (docs/lessons-learned.md, L6).
  await signOut(page);
  await signIn(page, admin);
  await openReservations(page);
  await expect(cards(page)).toHaveCount(0);
  await expect(
    main(page)
      .getByText("Aucune réservation en cours.", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
});
