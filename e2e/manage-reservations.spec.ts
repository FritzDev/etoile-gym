// An admin finds what a team booked at the handout, checks it out after a
// confirmation and cancels another reservation, restoring its stock. Search by
// coach, team and costume, filter by status, and a coach cannot open the admin
// screen (docs/TECHNICAL_PLAN.md, "Stock rules"; docs/DECISIONS.md, 010, 028
// and 065).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import {
  type Accounts,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  manageSectionLink,
  openManage,
  signIn,
  signOut,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Réservations" });
// What is on screen: Next.js keeps the pages left behind in the document.
const rows = (page: Page) =>
  main(page).locator("[data-reservation]").filter({ visible: true });
const rowOf = (page: Page, teamName: string) =>
  rows(page).filter({ hasText: teamName });
// The badge's words and its pastel tone must agree with the status.
const statusTone = (page: Page) =>
  main(page).locator("[data-tone]").filter({ visible: true }).first();
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");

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

async function openFromManage(page: Page) {
  await openManage(page);
  await manageSectionLink(page, "Réservations").click();
  await expect(heading(page)).toBeVisible();
}

async function search(page: Page, text: string) {
  await page.getByPlaceholder("Coach, équipe ou article").fill(text);
  await page.getByRole("button", { name: "Rechercher" }).click();
}

test("an admin finds a team's reservation, checks it out and cancels another", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelOne = `Tutus du gala ${token}`;
  const modelTwo = `Jupes du gala ${token}`;
  const teamOne = `Poussines pirates ${token}`;
  const teamTwo = `Benjamins acros ${token}`;
  const small = "5 ans";
  const large = "10 ans";
  const coachOne = await accounts.newUser({ role: "COACH" });
  const coachTwo = await accounts.newUser({ role: "COACH" });
  const coachOneName = `Aline Martin ${token}`;
  const coachTwoName = `Bruno Petit ${token}`;
  await accounts.client.user.update({
    where: { id: coachOne.id },
    data: { name: coachOneName },
  });
  await accounts.client.user.update({
    where: { id: coachTwo.id },
    data: { name: coachTwoName },
  });
  const admin = await accounts.newUser({ role: "ADMIN" });

  const modelA = await accounts.client.costumeModel.create({
    data: { name: modelOne, categoryId: startingCategoryIds.BOTTOM },
  });
  const modelB = await accounts.client.costumeModel.create({
    data: { name: modelTwo, categoryId: startingCategoryIds.BOTTOM },
  });
  const smallVariant = await accounts.client.variant.create({
    data: {
      costumeModelId: modelA.id,
      sizeValue: "5",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 6,
      availableQty: 6,
    },
  });
  const largeVariant = await accounts.client.variant.create({
    data: {
      costumeModelId: modelA.id,
      sizeValue: "10",
      sizeType: "AGE",
      sortOrder: 1,
      totalQty: 6,
      availableQty: 6,
    },
  });
  const uniqueVariant = await accounts.client.variant.create({
    data: {
      costumeModelId: modelB.id,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 6,
      availableQty: 6,
    },
  });
  const first = await bookFor(accounts, coachOne.id, teamOne, [
    { variantId: smallVariant.id, quantity: 2 },
    { variantId: largeVariant.id, quantity: 3 },
  ]);
  const second = await bookFor(accounts, coachOne.id, teamTwo, [
    { variantId: uniqueVariant.id, quantity: 1 },
  ]);
  await bookFor(accounts, coachTwo.id, `Minimes étoiles ${token}`, [
    { variantId: uniqueVariant.id, quantity: 1 },
  ]);

  await signIn(page, admin);
  await openFromManage(page);
  await expectNoSidewaysScroll(page);

  // Searching by the team leaves the other teams out of the list. The coach's
  // own teams stay beside their name.
  await search(page, teamOne);
  await expect(rowOf(page, teamOne)).toHaveCount(1);
  await expect(rowOf(page, teamTwo)).toHaveCount(0);

  // Searching by the costume finds every reservation that has it.
  await search(page, modelOne);
  await expect(rowOf(page, teamOne)).toHaveCount(1);
  await expect(rowOf(page, teamTwo)).toHaveCount(0);

  // Searching by the coach finds all of their teams. Each row says whose it is;
  // a computer's table has a coach column, a phone's card its second line.
  await search(page, coachOneName);
  await expect(rowOf(page, teamOne)).toHaveCount(1);
  await expect(rowOf(page, teamTwo)).toHaveCount(1);
  await expect(rowOf(page, teamOne)).toContainText(coachOneName);
  await expect(rowOf(page, teamTwo)).toContainText(coachOneName);

  // The chips count what the search would show, per status.
  await expect(
    main(page).getByRole("link", {
      name: "À remettre, 2 réservations",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("link", {
      name: "Sorties, 0 réservation",
      exact: true,
    }),
  ).toBeVisible();

  // The list is cards on a phone and a table on a computer
  // (docs/design/redesign/README.md, Gestion → Réservations). A phone has no
  // « Toutes » chip; a computer keeps it.
  const cards = main(page).locator('[data-layout="cards"]');
  const table = main(page).locator('[data-layout="table"]');
  const allChip = main(page).getByRole("link", { name: /^Toutes,/ });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cards).toBeVisible();
  await expect(table).toBeHidden();
  await expect(allChip).toBeHidden();
  await expectNoSidewaysScroll(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(cards).toBeHidden();
  await expect(table).toBeVisible();
  await expect(allChip).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Filtering by status: nothing has been handed out yet. The status chips
  // carry their counts and the chosen one is the list's current address.
  await main(page)
    .getByRole("link", { name: /^Sorties,/ })
    .click();
  await expect(
    main(page).getByText("Aucune réservation ne correspond à ces filtres."),
  ).toBeVisible();
  await main(page)
    .getByRole("link", { name: /^À remettre,/ })
    .click();
  await expect(rowOf(page, teamOne)).toHaveCount(1);
  await expect(rowOf(page, teamTwo)).toHaveCount(1);
  await expectNoSidewaysScroll(page);

  // The handout view lists what to give to this team, on a phone.
  await rowOf(page, teamOne)
    .getByRole("link", { name: teamOne, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: teamOne }),
  ).toBeVisible();
  const coach = main(page)
    .locator("[data-person]")
    .filter({ hasText: coachOneName, visible: true });
  await expect(coach.getByText("Coach", { exact: true })).toBeVisible();
  await expect(coach.getByText(teamOne, { exact: true })).toBeVisible();
  await expect(page.getByText(`${modelOne} — taille ${small}`)).toBeVisible();
  await expect(page.getByText(`${modelOne} — taille ${large}`)).toBeVisible();
  await expect(statusTone(page)).toHaveAttribute("data-tone", "information");
  await expectNoSidewaysScroll(page);

  // Checking out asks first; leaving the question changes nothing.
  await main(page).getByRole("button", { name: "Marquer sorti" }).click();
  await dialog(page).getByRole("button", { name: "Annuler" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(
    main(page).getByRole("button", { name: "Marquer sorti" }),
  ).toBeVisible();
  expect(
    (
      await accounts.client.reservation.findUniqueOrThrow({
        where: { id: first.id },
      })
    ).status,
  ).toBe("RESERVED");

  await main(page).getByRole("button", { name: "Marquer sorti" }).click();
  await dialog(page).getByRole("button", { name: "Marquer sorti" }).click();
  await expect(toast(page, "Réservation marquée sortie.").last()).toBeVisible();
  await expect(main(page).locator("[data-status]").first()).toHaveAttribute(
    "data-status",
    "CHECKED_OUT",
  );
  await expect(statusTone(page)).toHaveAttribute("data-tone", "warning");
  await expect(page.getByText(/^Sortie le/)).toBeVisible();
  await expect(page.getByText(`par ${admin.name}`)).toBeVisible();
  // What was to hand out is now out: the section says so, and no total invites
  // the admin to give the costumes a second time.
  await expect(
    main(page).getByRole("heading", {
      level: 2,
      name: "Pièces rendues",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("heading", {
      level: 2,
      name: "À remettre",
      exact: true,
    }),
  ).toHaveCount(0);
  const checkedOut = await accounts.client.reservation.findUniqueOrThrow({
    where: { id: first.id },
  });
  expect(checkedOut.status).toBe("CHECKED_OUT");
  expect(checkedOut.checkedOutAt).not.toBeNull();
  expect(checkedOut.checkedOutById).toBe(admin.id);
  // The handout still holds the stock.
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: smallVariant.id },
      })
    ).availableQty,
  ).toBe(4);

  // Cancelling the other reservation asks too, and gives its stock back.
  await main(page)
    .getByRole("link", { name: "Retour aux réservations" })
    .click();
  await expect(heading(page)).toBeVisible();
  await search(page, teamTwo);
  await expect(rowOf(page, teamTwo)).toHaveCount(1);
  await rowOf(page, teamTwo)
    .getByRole("link", { name: teamTwo, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: teamTwo }),
  ).toBeVisible();
  await main(page)
    .getByRole("button", { name: "Annuler la réservation" })
    .click();
  await dialog(page)
    .getByRole("button", { name: "Annuler la réservation" })
    .click();
  await expect(
    toast(page, "Réservation annulée. Le stock redevient disponible.").last(),
  ).toBeVisible();
  await expect(main(page).locator("[data-status]").first()).toHaveAttribute(
    "data-status",
    "CANCELLED",
  );
  await expect(statusTone(page)).toHaveAttribute("data-tone", "neutral");
  const cancelled = await accounts.client.reservation.findUniqueOrThrow({
    where: { id: second.id },
  });
  expect(cancelled.status).toBe("CANCELLED");
  expect(cancelled.cancelledAt).not.toBeNull();
  // Its piece is back: the other team still holds one of this variant.
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: uniqueVariant.id },
      })
    ).availableQty,
  ).toBe(5);
  // A cancelled reservation has nothing to hand out: the section is neutral.
  await expect(
    main(page).getByRole("heading", {
      level: 2,
      name: "Articles",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("heading", {
      level: 2,
      name: "À remettre",
      exact: true,
    }),
  ).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Two admins at the handout, or a coach who cancelled first: the refusal
  // re-reads the page, so the stale buttons and status do not stay on screen.
  const racedTeam = `Cadettes jungle ${token}`;
  const raced = await bookFor(accounts, coachTwo.id, racedTeam, [
    { variantId: largeVariant.id, quantity: 1 },
  ]);
  await main(page)
    .getByRole("link", { name: "Retour aux réservations" })
    .click();
  await expect(heading(page)).toBeVisible();
  await search(page, racedTeam);
  await expect(rowOf(page, racedTeam)).toHaveCount(1);
  await rowOf(page, racedTeam)
    .getByRole("link", { name: racedTeam, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: racedTeam }),
  ).toBeVisible();
  await accounts.client.reservation.update({
    where: { id: raced.id },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });
  await main(page)
    .getByRole("button", { name: "Annuler la réservation" })
    .click();
  await dialog(page)
    .getByRole("button", { name: "Annuler la réservation" })
    .click();
  await expect(
    toast(
      page,
      "Cette réservation n’est plus réservée. Rechargez la page.",
    ).last(),
  ).toBeVisible();
  await expect(main(page).locator("[data-status]").first()).toHaveAttribute(
    "data-status",
    "CANCELLED",
  );
  await expect(
    main(page).getByRole("button", { name: "Annuler la réservation" }),
  ).toHaveCount(0);

  // A coach changed the lines after the admin's page was read: the checkout
  // is refused as stale, so the admin hands out what the database holds, not
  // what the old page said.
  const staleTeam = `Poussines cirques ${token}`;
  const stale = await bookFor(accounts, coachOne.id, staleTeam, [
    { variantId: smallVariant.id, quantity: 2 },
  ]);
  await closeToasts(page);
  await main(page)
    .getByRole("link", { name: "Retour aux réservations" })
    .click();
  await expect(heading(page)).toBeVisible();
  await search(page, staleTeam);
  await expect(rowOf(page, staleTeam)).toHaveCount(1);
  await rowOf(page, staleTeam)
    .getByRole("link", { name: staleTeam, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: staleTeam }),
  ).toBeVisible();
  // The coach lowers the line's quantity, as their own screen does: the
  // reservation stays RESERVED and its clock moves.
  await accounts.client.reservationLine.updateMany({
    where: { reservationId: stale.id },
    data: { quantity: 1 },
  });
  await accounts.client.variant.update({
    where: { id: smallVariant.id },
    data: { availableQty: { increment: 1 } },
  });
  await accounts.client.reservation.update({
    where: { id: stale.id },
    data: { updatedAt: new Date() },
  });
  await main(page).getByRole("button", { name: "Marquer sorti" }).click();
  await dialog(page).getByRole("button", { name: "Marquer sorti" }).click();
  await expect(
    toast(
      page,
      "Cette réservation a été modifiée entre-temps. Rechargez la page.",
    ).last(),
  ).toBeVisible();
  // Nothing was checked out: the refusal says to reload, and the page's
  // status stays what the database holds.
  expect(
    (
      await accounts.client.reservation.findUniqueOrThrow({
        where: { id: stale.id },
      })
    ).status,
  ).toBe("RESERVED");

  // A coach cannot open the admin screen, not even by typing its address.
  await signOut(page);
  await signIn(page, { ...coachOne, name: coachOneName });
  for (const path of [
    "/portal/manage/reservations",
    `/portal/manage/reservations/${second.id}`,
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { level: 1, name: "Page introuvable" }),
    ).toBeVisible();
  }
});
