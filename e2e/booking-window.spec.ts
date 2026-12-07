// An admin sets the booking window in Paris time, closes and reopens it at
// once; a coach reads the same status on the home page.
import type { Page } from "@playwright/test";
import { formatParisDateTimeInput } from "../src/lib/core/dates.ts";
import {
  type Accounts,
  expect,
  expectNoSidewaysScroll,
  openManage,
  signIn,
  signOut,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true }).filter({ visible: true });
const shown = (page: Page, text: string) => toast(page, text).last();
// Next.js keeps earlier pages, hidden: only the visible status line counts.
const status = (page: Page, pattern: RegExp) =>
  main(page).getByText(pattern).filter({ visible: true });

const day = 24 * 60 * 60 * 1000;
const parisInput = (date: Date) => formatParisDateTimeInput(date);

async function openBookingWindow(page: Page, accounts: Accounts) {
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openManage(page);
  await main(page)
    .getByRole("link", { name: /Période de réservation/ })
    .click();
  await expect(heading(page, "Période de réservation")).toBeVisible();
}

test("an admin sets the window, closes and reopens it, and a coach sees it", async ({
  page,
  accounts,
}) => {
  await openBookingWindow(page, accounts);

  // The closing must come after the opening.
  const now = Date.now();
  const opening = new Date(now - 2 * day);
  const closing = new Date(now + 2 * day);
  await field(page, "Ouverture").fill(parisInput(opening));
  await field(page, "Fermeture").fill(parisInput(new Date(now - 3 * day)));
  await button(page, "Enregistrer la période").click();
  await expect(
    shown(page, "La fermeture doit être après l’ouverture."),
  ).toBeVisible();

  // A real period opens booking now.
  await field(page, "Fermeture").fill(parisInput(closing));
  await button(page, "Enregistrer la période").click();
  await expect(
    shown(page, "Période de réservation enregistrée."),
  ).toBeVisible();
  await expect(
    status(page, /^Les réservations sont ouvertes jusqu’au /),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Closing by hand takes effect at once, then reopening lifts it.
  await button(page, "Fermer les réservations").click();
  await expect(shown(page, "Réservations fermées.")).toBeVisible();
  await expect(status(page, /^Les réservations sont fermées\.$/)).toBeVisible();

  await button(page, "Rouvrir les réservations").click();
  await expect(shown(page, "Réservations rouvertes.")).toBeVisible();
  await expect(
    status(page, /^Les réservations sont ouvertes jusqu’au /),
  ).toBeVisible();

  // Lifting the manual close is not enough when the dates have already passed.
  await field(page, "Ouverture").fill(parisInput(new Date(now - 3 * day)));
  await field(page, "Fermeture").fill(parisInput(new Date(now - 1 * day)));
  await button(page, "Enregistrer la période").click();
  await expect(
    shown(page, "Période de réservation enregistrée."),
  ).toBeVisible();
  await button(page, "Fermer les réservations").click();
  await expect(shown(page, "Réservations fermées.")).toBeVisible();
  await button(page, "Rouvrir les réservations").click();
  await expect(
    shown(
      page,
      "La fermeture manuelle est levée, mais la date de fermeture est passée. Réglez une nouvelle période.",
    ),
  ).toBeVisible();
  await expect(status(page, /^Les réservations sont fermées\.$/)).toBeVisible();

  // A period that starts later is shown as not open yet.
  const later = new Date(now + 3 * day);
  const laterClose = new Date(now + 5 * day);
  await field(page, "Ouverture").fill(parisInput(later));
  await field(page, "Fermeture").fill(parisInput(laterClose));
  await button(page, "Enregistrer la période").click();
  await expect(
    shown(page, "Période de réservation enregistrée."),
  ).toBeVisible();
  await expect(status(page, /^Les réservations ouvrent le /)).toBeVisible();

  // A coach reads it on the home page, with the label and dates the card owns.
  await signOut(page);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  const card = main(page).locator('[data-slot="booking-window"]');
  await expect(card).toHaveAttribute("data-state", "not-open");
  await expect(card.getByText("Ouverture à venir")).toBeVisible();
  await expect(status(page, /^Les réservations ouvrent le /)).toBeVisible();
  await expect(
    card.getByText(/^Période de réservation : du .+ au .+\.$/),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});
