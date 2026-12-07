// A coach checks their own reservations on a phone and on a computer: the two
// tabs with their counts, the search, a page per tab, removing a line,
// cancelling, and that another coach's reservations are not here. Cancelling
// and removing still work once booking is closed (docs/DECISIONS.md, 010).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  type Accounts,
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
const search = (page: Page) =>
  main(page).getByPlaceholder("Équipe ou costume").filter({ visible: true });

// A computer shows one reservation's detail beside the list; choosing a
// summary card is what a phone already shows in full.
async function selectCard(page: Page, teamName: string) {
  await cardOf(page, teamName).locator("[data-summary]").click();
}

function removeButton(
  page: Page,
  teamName: string,
  modelName: string,
  label: string,
) {
  return page.getByRole("button", {
    name: `Retirer « ${modelName} — taille ${label} » de l’équipe ${teamName}`,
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
    data: { name: modelName, category: "BOTTOM" },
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
  const removeShort = removeButton(page, teamOne, modelName, shortLabel);
  await removeShort.click();
  await dialog(page).getByRole("button", { name: "Garder" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(removeShort).toBeVisible();

  // The line leaves, its stock comes back, and it stays in the history.
  await removeShort.click();
  await dialog(page).getByRole("button", { name: "Retirer la ligne" }).click();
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
  await expect(removeButton(page, teamOne, modelName, shortLabel)).toHaveCount(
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
  await removeButton(page, teamOne, modelName, longLabel).click();
  await dialog(page).getByRole("button", { name: "Retirer la ligne" }).click();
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

test("the tabs keep their counts, search and pages in the address", async ({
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
  await page.goto(`/portal/reservations?q=${token}`);
  await expect(heading(page)).toBeVisible();
  await expect(search(page)).toHaveValue(token);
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

  // The closed tab starts at its own first page, keeping the search.
  await pastTab(page).click();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("tab"))
    .toBe("past");
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();
  await expect(search(page)).toHaveValue(token);
  await expect(cards(page)).toHaveCount(20);
  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect(cards(page)).toHaveCount(21);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");

  // A reload rebuilds the same tab and the same loaded pages.
  await page.reload();
  await expect(search(page)).toHaveValue(token);
  await expect(pastTab(page)).toHaveAttribute("aria-current", "page");
  await expect(cards(page)).toHaveCount(21);

  // Going back to the open tab keeps the search and starts again at page one.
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
    data: { name: `Tutus du gala ${token}`, category: "BOTTOM" },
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
