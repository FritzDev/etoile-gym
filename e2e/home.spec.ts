// The coach's home screen: the booking-window card in each of its states, the
// two tiles and the coach's own reservations in progress
// (docs/design/redesign/README.md, "Coach" → Home).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { basketStorageKey } from "../src/lib/basket/basket.ts";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import { formatDateTime } from "../src/lib/core/dates.ts";
import {
  type Accounts,
  expect,
  expectNoSidewaysScroll,
  signIn,
  test,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
const windowCard = (page: Page) =>
  main(page).locator('[data-slot="booking-window"]');
const tiles = (page: Page) => main(page).locator("[data-tile]");
const basketTile = (page: Page) => tiles(page).filter({ hasText: "panier" });
const reservationsTile = (page: Page) =>
  tiles(page).filter({ hasText: "Réservations en cours" });
const reservationCards = (page: Page) =>
  main(page).locator('[data-slot="home-reservation"]');
const day = 24 * 60 * 60 * 1000;

// The window is global: each test sets the state it reads, and the last one
// leaves booking open for the files that follow.
async function setWindow(
  accounts: Accounts,
  {
    opensAt,
    closesAt,
    closedAt = null,
  }: { opensAt: Date; closesAt: Date; closedAt?: Date | null },
) {
  await accounts.client.bookingWindow.upsert({
    where: { id: 1 },
    update: { opensAt, closesAt, closedAt },
    create: { id: 1, opensAt, closesAt, closedAt },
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

test("the home starts with its content under a hidden Accueil title", async ({
  page,
  accounts,
}) => {
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/portal");
    await expect(heading(page, "Accueil")).toBeVisible();
    await expect(page.getByText(/Bonjour/)).toHaveCount(0);

    // One title, for assistive technology, that never names the coach.
    const title = page.locator("h1");
    await expect(title).toHaveCount(1);
    await expect(title).toHaveText("Accueil");
    await expect(title).not.toContainText(coach.name);
    const titleBox = await title.boundingBox();
    expect(titleBox?.width ?? Infinity).toBeLessThanOrEqual(1);
    expect(titleBox?.height ?? Infinity).toBeLessThanOrEqual(1);

    // No empty gap where the greeting was: the first card starts directly at
    // the page's top padding, as content does on the other portal screens.
    const firstCard = windowCard(page);
    await expect(firstCard).toBeVisible();
    const gap = await firstCard.evaluate((card) => {
      const main = card.closest("main");
      if (!main) {
        throw new Error("the home card sits outside main");
      }
      const style = getComputedStyle(main);
      return (
        card.getBoundingClientRect().top -
        main.getBoundingClientRect().top -
        parseFloat(style.paddingTop)
      );
    });
    expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  }
});

test("the home shows the open window, the two counts and the coach's own reservations", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const now = Date.now();
  const opening = new Date(now - 2 * day);
  const closing = new Date(now + 2 * day);
  await setWindow(accounts, { opensAt: opening, closesAt: closing });

  const modelName = `Tutus du gala ${token}`;
  const model = await accounts.client.articleModel.create({
    data: { name: modelName, categoryId: startingCategoryIds.BOTTOM },
  });
  const variant = await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 20,
      availableQty: 20,
    },
  });
  const coach = await accounts.newUser({ role: "COACH" });
  const other = await accounts.newUser({ role: "COACH" });
  const ownTeam = `Poussines ${token}`;
  const returnTeam = `Minimes ${token}`;
  const otherTeam = `Benjamins ${token}`;
  const reserved = await bookFor(accounts, coach.id, ownTeam, [
    { variantId: variant.id, quantity: 2 },
  ]);
  const checkedOut = await bookFor(accounts, coach.id, returnTeam, [
    { variantId: variant.id, quantity: 1 },
  ]);
  await accounts.client.reservation.update({
    where: { id: checkedOut.id },
    data: {
      status: "CHECKED_OUT",
      checkedOutAt: new Date(),
      checkedOutById: coach.id,
      // Older than the reserved one, so the order of the cards is proven.
      createdAt: new Date(now - 60_000),
    },
  });
  await accounts.client.reservation.update({
    where: { id: reserved.id },
    data: { createdAt: new Date(now) },
  });
  // Another coach's reservation is in progress too, and must not be read.
  await bookFor(accounts, other.id, otherTeam, [
    { variantId: variant.id, quantity: 1 },
  ]);

  await signIn(page, coach);
  // A basket line lives on the phone: give the coach one, as a basket filled
  // before the article rename left it (its name under the old key, which must
  // still be read), and reload so the tile reads it.
  await page.evaluate(
    ({ key, variantId, modelName }) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          lines: [
            {
              variantId,
              quantity: 2,
              costumeModelName: modelName,
              label: "7 ans",
            },
          ],
          teamId: null,
          submissionId: null,
        }),
      );
    },
    { key: basketStorageKey(coach.id), variantId: variant.id, modelName },
  );
  await page.reload();
  await expect(heading(page, "Accueil")).toBeVisible();

  // The window: its state, its sentence and both dates.
  const card = windowCard(page);
  await expect(card).toHaveAttribute("data-state", "open");
  await expect(card.getByText("Réservations ouvertes")).toBeVisible();
  await expect(
    card.getByText(
      `Les réservations sont ouvertes jusqu’au ${formatDateTime(closing)}.`,
    ),
  ).toBeVisible();
  await expect(
    card.getByText(
      `Période de réservation : du ${formatDateTime(opening)} au ${formatDateTime(closing)}.`,
    ),
  ).toBeVisible();
  await expect(
    card.getByRole("link", { name: "Parcourir le catalogue" }),
  ).toHaveAttribute("href", "/portal/catalogue");

  // The two tiles: one basket line, two reservations in progress.
  await expect(basketTile(page)).toContainText("1");
  await expect(basketTile(page)).toContainText("Ligne dans le panier");
  await expect(reservationsTile(page)).toContainText("2");
  await expect(reservationsTile(page)).toContainText("Réservations en cours");

  // Only the coach's reservations in progress, most recent first.
  await expect(reservationCards(page)).toHaveCount(2);
  await expect(reservationCards(page).first()).toContainText(ownTeam);
  await expect(reservationCards(page).first()).toContainText(`${modelName} ×2`);
  await expect(reservationCards(page).nth(1)).toContainText(returnTeam);
  await expect(reservationCards(page).nth(1)).toContainText("Sorti");
  await expect(main(page).getByText(otherTeam)).toHaveCount(0);
  await expect(
    main(page).getByRole("link", { name: "Tout voir" }),
  ).toHaveAttribute("href", "/portal/reservations");
  await expectNoSidewaysScroll(page);

  // The computer layout keeps the same content and fits 1280 px.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await expect(heading(page, "Accueil")).toBeVisible();
  await expect(basketTile(page)).toContainText("Pas encore réservés");
  await expect(reservationsTile(page)).toContainText(ownTeam);
  await expectNoSidewaysScroll(page);
});

test("each booking-window state has its sentence, dates and tone, and keeps the catalogue and basket reachable", async ({
  page,
  accounts,
}) => {
  const now = Date.now();
  const opening = new Date(now - 2 * day);
  const closing = new Date(now + 2 * day);
  const coach = await accounts.newUser({ role: "COACH" });
  await setWindow(accounts, { opensAt: opening, closesAt: closing });
  await signIn(page, coach);
  const card = windowCard(page);

  // Closed by hand: the dates still say the window is open, so the hand note
  // is what tells the two closed states apart.
  const closedAt = new Date(now - 1_000);
  await setWindow(accounts, { opensAt: opening, closesAt: closing, closedAt });
  await page.reload();
  await expect(card).toHaveAttribute("data-state", "closed");
  await expect(card).toHaveAttribute("data-closed-by", "hand");
  await expect(card.getByText("Réservations fermées")).toBeVisible();
  await expect(card.getByText("Les réservations sont fermées.")).toBeVisible();
  await expect(
    card.getByText(
      `Fermées par un gestionnaire le ${formatDateTime(closedAt)}.`,
    ),
  ).toBeVisible();
  await expect(
    card.getByText(
      `Période de réservation : du ${formatDateTime(opening)} au ${formatDateTime(closing)}.`,
    ),
  ).toBeVisible();
  await expect(
    card.getByRole("link", { name: "Parcourir le catalogue" }),
  ).toHaveAttribute("href", "/portal/catalogue");
  await expect(
    card.getByRole("link", { name: "Préparer le panier" }),
  ).toHaveAttribute("href", "/portal/basket");

  // Closed by its dates: no hand note, and the dates are still shown.
  await setWindow(accounts, {
    opensAt: new Date(now - 5 * day),
    closesAt: new Date(now - 3 * day),
  });
  await page.reload();
  await expect(card).toHaveAttribute("data-state", "closed");
  await expect(card).not.toHaveAttribute("data-closed-by", "hand");
  await expect(
    card.getByText(/^Les réservations sont fermées\.$/),
  ).toBeVisible();
  await expect(card.getByText(/^Fermées par un gestionnaire le /)).toHaveCount(
    0,
  );
  await expect(card.getByText(/^Période de réservation : du /)).toBeVisible();
  await expect(
    card.getByRole("link", { name: "Préparer le panier" }),
  ).toBeVisible();

  // Not open yet: the sentence names the opening date.
  const later = new Date(now + 3 * day);
  const laterClose = new Date(now + 5 * day);
  await setWindow(accounts, { opensAt: later, closesAt: laterClose });
  await page.reload();
  await expect(card).toHaveAttribute("data-state", "not-open");
  await expect(card.getByText("Ouverture à venir")).toBeVisible();
  await expect(
    card.getByText(`Les réservations ouvrent le ${formatDateTime(later)}.`),
  ).toBeVisible();
  await expect(
    card.getByRole("link", { name: "Préparer le panier" }),
  ).toBeVisible();

  // No period at all: no dates, and booking cannot open.
  await accounts.client.bookingWindow.deleteMany();
  await page.reload();
  await expect(card).toHaveAttribute("data-state", "not-configured");
  await expect(
    card.getByText("Les réservations ne sont pas encore ouvertes."),
  ).toBeVisible();
  await expect(card.getByText(/^Période de réservation : /)).toHaveCount(0);
  await expect(
    card.getByRole("link", { name: "Parcourir le catalogue" }),
  ).toBeVisible();

  // Leave booking open for the files that follow.
  await setWindow(accounts, {
    opensAt: new Date(now - 1_000),
    closesAt: new Date(now + day),
  });
});

test("the reservations tile marks the teams the three cards cannot show", async ({
  page,
  accounts,
}) => {
  // The tile's detail line is the computer's: on a phone the tile is a square.
  await page.setViewportSize({ width: 1280, height: 900 });
  const token = randomUUID().slice(0, 8);
  const now = Date.now();
  await setWindow(accounts, {
    opensAt: new Date(now - day),
    closesAt: new Date(now + day),
  });

  const model = await accounts.client.articleModel.create({
    data: {
      name: `Tutus du défilé ${token}`,
      categoryId: startingCategoryIds.BOTTOM,
    },
  });
  const variant = await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 10,
      availableQty: 10,
    },
  });
  const coach = await accounts.newUser({ role: "COACH" });
  const teams = ["Poussines", "Minimes", "Benjamins", "Juniors"].map(
    (name) => `${name} ${token}`,
  );
  for (const [index, teamName] of teams.entries()) {
    const reservation = await bookFor(accounts, coach.id, teamName, [
      { variantId: variant.id, quantity: 1 },
    ]);
    // The last one is the most recent, now that createdAt is not the clock's.
    await accounts.client.reservation.update({
      where: { id: reservation.id },
      data: { createdAt: new Date(now + index * 1_000) },
    });
  }

  await signIn(page, coach);
  await expect(heading(page, "Accueil")).toBeVisible();

  // Four in progress, but only three cards: the detail says the list goes on.
  const tile = reservationsTile(page);
  await expect(tile).toContainText("4");
  await expect(tile).toContainText(`${teams[3]}, ${teams[2]}, ${teams[1]} …`);
  await expect(reservationCards(page)).toHaveCount(3);
  // The team whose card is not shown appears nowhere on the screen.
  await expect(main(page).getByText(teams[0])).toHaveCount(0);
});

test("a coach with nothing sees zero counts and an empty section", async ({
  page,
  accounts,
}) => {
  const now = Date.now();
  await setWindow(accounts, {
    opensAt: new Date(now - day),
    closesAt: new Date(now + day),
  });
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);

  await expect(basketTile(page)).toContainText("0");
  await expect(reservationsTile(page)).toContainText("0");
  await expect(
    main(page).getByText("Aucune réservation en cours."),
  ).toBeVisible();
  await expect(reservationCards(page)).toHaveCount(0);
  await expect(
    main(page).getByRole("link", { name: "Tout voir" }),
  ).toHaveAttribute("href", "/portal/reservations");
  await expectNoSidewaysScroll(page);
});
