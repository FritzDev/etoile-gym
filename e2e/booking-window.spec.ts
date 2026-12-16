// An admin sets the booking window in Paris time, closes and reopens it at
// once; a coach reads the same status on the home page.
import type { Page } from "@playwright/test";
import { formatParisDateTimeInput } from "../src/lib/core/dates.ts";
import {
  type Accounts,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  openManage,
  signIn,
  signOut,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });
const dialogButton = (page: Page, name: string) =>
  dialog(page).getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true }).filter({ visible: true });
const shown = (page: Page, text: string) => toast(page, text).last();
// Next.js keeps earlier pages, hidden: only the visible status line counts.
const status = (page: Page, pattern: RegExp) =>
  main(page).getByText(pattern).filter({ visible: true });
const timeline = (page: Page) =>
  main(page).locator("[data-slot='booking-window-timeline']");

const day = 24 * 60 * 60 * 1000;
const parisInput = (date: Date) => formatParisDateTimeInput(date);

async function openBookingWindow(page: Page, accounts: Accounts) {
  // The test owns the one row, so it can show the state before any dates.
  await accounts.client.bookingWindow.deleteMany();
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openManage(page);
  await main(page)
    .getByRole("link", { name: /Période de réservation/ })
    .click();
  await expect(heading(page, "Période de réservation")).toBeVisible();
}

// The question is opened from the page's own button. A pointer click can be
// lost while the sheet it just dismissed settles: the control moves between
// Playwright's hit test and its dispatch, and the click raises no error. The
// button is enabled and the question is client state, so call its own click,
// as the toast and sign-in buttons do (docs/lessons-learned.md, L29).
async function openCloseQuestion(page: Page) {
  const trigger = button(page, "Fermer les réservations");
  await expect(trigger).toBeVisible();
  await expect(trigger).toBeEnabled();
  await trigger.dispatchEvent("click");
  await expect(dialog(page)).toBeVisible();
  await expect(
    dialog(page).getByRole("heading", { name: "Fermer les réservations ?" }),
  ).toBeVisible();
}

// Closing by hand asks first: the question says what stays true, and keeping
// the reservations leaves the window as it was.
async function closeBooking(page: Page, state: "open" | "closed" = "open") {
  // A toast from the save just made can sit over the sheet's buttons.
  await closeToasts(page);
  await openCloseQuestion(page);
  await dialogButton(page, "Garder").click();
  await expect(dialog(page)).toBeHidden();
  await expect(
    status(
      page,
      state === "open"
        ? /^Les réservations sont ouvertes jusqu’au /
        : /^Les réservations sont fermées\.$/,
    ),
  ).toBeVisible();

  await openCloseQuestion(page);
  await dialogButton(page, "Fermer les réservations").click();
  await expect(shown(page, "Réservations fermées.")).toBeVisible();
}

test("an admin sets the window, closes and reopens it, and a coach sees it", async ({
  page,
  accounts,
}) => {
  await openBookingWindow(page, accounts);

  // Before any dates, the screen says so and the timeline has no period.
  await expect(
    status(page, /^Les réservations ne sont pas encore ouvertes\.$/),
  ).toBeVisible();
  await expect(timeline(page)).toHaveAttribute("data-state", "not-configured");
  await expect(timeline(page)).toContainText("non réglée");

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

  // A real period opens booking now, and its timeline names both dates.
  await field(page, "Fermeture").fill(parisInput(closing));
  await button(page, "Enregistrer la période").click();
  await expect(
    shown(page, "Période de réservation enregistrée."),
  ).toBeVisible();
  await expect(
    status(page, /^Les réservations sont ouvertes jusqu’au /),
  ).toBeVisible();
  await expect(timeline(page)).toHaveAttribute("data-state", "open");
  await expect(timeline(page)).toContainText("Ouverture ·");
  await expect(timeline(page)).toContainText("Fermeture ·");
  await expectNoSidewaysScroll(page);

  // Closing by hand asks first, then takes effect at once; reopening lifts it.
  await closeBooking(page);
  await expect(status(page, /^Les réservations sont fermées\.$/)).toBeVisible();
  await expect(
    main(page).locator("[data-slot='booking-window-state']"),
  ).toHaveAttribute("data-closed-by", "hand");
  await expect(timeline(page)).toHaveAttribute("data-state", "closed");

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
  await expect(status(page, /^Les réservations sont fermées\.$/)).toBeVisible();
  await expect(timeline(page)).toHaveAttribute("data-state", "closed");
  await closeBooking(page, "closed");
  await expect(status(page, /^Les réservations sont fermées\.$/)).toBeVisible();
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
  await expect(timeline(page)).toHaveAttribute("data-state", "not-open");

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
