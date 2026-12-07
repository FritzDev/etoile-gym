// A coach checks their own reservations on a phone: the list with its
// statuses, removing a line, cancelling, and that another coach's
// reservations are not here. Cancelling and removing still work once booking
// is closed (docs/DECISIONS.md, 010).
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
const cards = (page: Page) => main(page).locator("[data-reservation]");
const cardOf = (page: Page, teamName: string) =>
  cards(page).filter({ hasText: teamName });
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");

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
  const one = cardOf(page, teamOne);
  const two = cardOf(page, teamTwo);
  await expect(one).toHaveAttribute("data-status", "RESERVED");
  await expect(two).toHaveAttribute("data-status", "RESERVED");
  await expect(one).toContainText("Réservée le");
  await expectNoSidewaysScroll(page);

  // Removing a line asks first, and the refusal leaves everything as it was.
  const removeShort = one.getByRole("button", {
    name: `Retirer « ${modelName} — taille ${shortLabel} »`,
  });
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
  await expect(removeShort).toHaveCount(0);
  await expect(one).toHaveAttribute("data-status", "RESERVED");
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: short.id },
      })
    ).availableQty,
  ).toBe(6);

  // Cancelling the other reservation asks too, and works while booking is
  // closed.
  await two.getByRole("button", { name: "Annuler la réservation" }).click();
  await dialog(page)
    .getByRole("button", { name: "Annuler la réservation" })
    .click();
  await expect(dialog(page)).toBeHidden();
  await expect(
    toast(page, "Réservation annulée. Le stock redevient disponible.").last(),
  ).toBeVisible();
  await closeToasts(page);
  await expect(two).toHaveAttribute("data-status", "CANCELLED");
  await expect(two).toContainText("Réservée le");

  // Removing the last open line cancels the reservation with it.
  await one
    .getByRole("button", {
      name: `Retirer « ${modelName} — taille ${longLabel} »`,
    })
    .click();
  await dialog(page).getByRole("button", { name: "Retirer la ligne" }).click();
  await expect(
    toast(
      page,
      "Ligne retirée : la réservation n’a plus de ligne et est annulée.",
    ).last(),
  ).toBeVisible();
  await expect(one).toHaveAttribute("data-status", "CANCELLED");
  await expect(dialog(page)).toBeHidden();
  await expectNoSidewaysScroll(page);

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

  // An admin who booked nothing sees the empty list, not another coach's.
  await signOut(page);
  await signIn(page, admin);
  await openReservations(page);
  await expect(cards(page)).toHaveCount(0);
  await expect(
    main(page).getByText("Aucune réservation pour le moment."),
  ).toBeVisible();
});
