// The Gestion hub: the four counters and the lists they open, the booking
// window chip, the reservations still to handle and the three sections
// (docs/DECISIONS.md, 041 and 055; docs/design/redesign/README.md, Gestion).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import { formatDate } from "../src/lib/core/dates.ts";
import {
  type Accounts,
  expect,
  expectNoSidewaysScroll,
  manageSectionLink,
  openManage,
  signIn,
  test,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const counter = (page: Page, key: string) =>
  main(page).locator(`[data-counter='${key}']`).filter({ visible: true });
const sections = (page: Page) =>
  main(page)
    .getByRole("heading", { level: 2 })
    .filter({ visible: true })
    .filter({ hasText: /^(Pilotage|Catalogue|Club)$/ });

const day = 24 * 60 * 60 * 1000;

async function setBookingWindow(
  accounts: Accounts,
  {
    closed = false,
    opensAt,
    closesAt,
  }: { closed?: boolean; opensAt?: Date; closesAt?: Date } = {},
) {
  const now = Date.now();
  const opening = opensAt ?? new Date(now - day);
  const closing = closesAt ?? new Date(now + day);
  const closedAt = closed ? new Date(now) : null;
  await accounts.client.bookingWindow.upsert({
    where: { id: 1 },
    create: { id: 1, opensAt: opening, closesAt: closing, closedAt },
    update: { opensAt: opening, closesAt: closing, closedAt },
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

// The counters as the database counts them, never as the mock invents them.
async function expectedCounters(accounts: Accounts) {
  const grouped = await accounts.client.reservation.groupBy({
    by: ["status"],
    _count: { _all: true },
  });
  const countOf = (status: string) =>
    grouped.find((row) => row.status === status)?._count._all ?? 0;
  const losses = await accounts.client.reservationLine.count({
    where: {
      removedAt: null,
      returnedQty: {
        not: null,
        lt: accounts.client.reservationLine.fields.quantity,
      },
      reservation: { status: "RETURNED" },
    },
  });
  return {
    reserved: countOf("RESERVED"),
    "checked-out": countOf("CHECKED_OUT"),
    returned: countOf("RETURNED"),
    losses,
  };
}

async function readyManage(
  page: Page,
  admin: Awaited<ReturnType<Accounts["newUser"]>>,
) {
  await signIn(page, admin);
  await openManage(page);
  await expect(heading(page, "Gestion")).toBeVisible();
}

test("the phone layout shows the counters, the booking chip and the three sections", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const admin = await accounts.newUser({ role: "ADMIN" });
  await setBookingWindow(accounts);
  const expected = await expectedCounters(accounts);

  await readyManage(page, admin);

  // The counters are counted by the database and each opens its list.
  for (const [key, href] of [
    ["reserved", "/portal/manage/reservations"],
    ["checked-out", "/portal/manage/reservations?status=CHECKED_OUT"],
    ["returned", "/portal/manage/reservations?status=RETURNED"],
    ["losses", "/portal/manage/losses"],
  ] as const) {
    await expect(counter(page, key)).toHaveAttribute("href", href);
    await expect(counter(page, key)).toHaveAttribute(
      "data-count",
      String(expected[key]),
    );
  }

  // The booking window's chip names the state and opens its screen.
  const chip = main(page).getByRole("link", { name: "Réservations ouvertes" });
  await expect(chip).toHaveAttribute("href", "/portal/manage/booking-window");
  await chip.click();
  await expect(heading(page, "Période de réservation")).toBeVisible();

  // A closed window says so when the admin comes back.
  await openManage(page);
  await setBookingWindow(accounts, { closed: true });
  await page.reload();
  await expect(
    main(page).getByRole("link", { name: "Réservations fermées" }),
  ).toBeVisible();

  // A period that opens later says when, without making the header too wide:
  // the longest month, on the narrowest phone, and a year no run can reach.
  const opening = new Date("2099-09-29T10:00:00Z");
  await setBookingWindow(accounts, {
    opensAt: opening,
    closesAt: new Date(opening.getTime() + 2 * day),
  });
  await page.reload();
  await expect(
    main(page).getByRole("link", {
      name: `Ouverture le ${formatDate(opening)}`,
    }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
  await setBookingWindow(accounts);

  // The three sections, and the pages they lead to.
  await page.reload();
  await expect(sections(page)).toHaveText(["Pilotage", "Catalogue", "Club"]);
  for (const [name, href] of [
    ["Réservations", "/portal/manage/reservations"],
    ["Période de réservation", "/portal/manage/booking-window"],
    ["Manquants ou abîmés", "/portal/manage/losses"],
    ["Costumes", "/portal/manage/catalogue"],
    ["Catégories", "/portal/manage/categories"],
    ["Couleurs", "/portal/manage/colours"],
    ["Comptes", "/portal/manage/accounts"],
    ["Équipes", "/portal/manage/teams"],
  ] as const) {
    await expect(manageSectionLink(page, name)).toHaveAttribute("href", href);
  }
  // The pending handouts are repeated on the Réservations row.
  await expect(
    main(page).getByText(`${expected.reserved} à remettre`, { exact: true }),
  ).toBeVisible();
  // The phone goes back up to the home screen, not back in history.
  await expect(
    main(page).getByRole("link", { name: "Retour à l’accueil" }),
  ).toHaveAttribute("href", "/portal");
  await expectNoSidewaysScroll(page);
});

test("the computer layout lists the reservations that still need an action", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const token = randomUUID().slice(0, 8);
  const admin = await accounts.newUser({ role: "ADMIN" });
  const coach = await accounts.newUser({ role: "COACH" });
  const coachName = `Aline Martin ${token}`;
  await accounts.client.user.update({
    where: { id: coach.id },
    data: { name: coachName },
  });
  const firstModel = await accounts.client.costumeModel.create({
    data: {
      name: `Tutus rouges ${token}`,
      categoryId: startingCategoryIds.BOTTOM,
    },
  });
  const secondModel = await accounts.client.costumeModel.create({
    data: {
      name: `Jupes kaki ${token}`,
      categoryId: startingCategoryIds.BOTTOM,
    },
  });
  const firstVariant = await accounts.client.variant.create({
    data: {
      costumeModelId: firstModel.id,
      sizeType: "AGE",
      sizeValue: "7",
      sortOrder: 0,
      totalQty: 10,
      availableQty: 10,
    },
  });
  const secondVariant = await accounts.client.variant.create({
    data: {
      costumeModelId: secondModel.id,
      sizeType: "AGE",
      sizeValue: "10",
      sortOrder: 0,
      totalQty: 10,
      availableQty: 10,
    },
  });
  const reservedTeam = `Poussines ${token}`;
  const checkedOutTeam = `Minimes ${token}`;
  const returnedTeam = `Benjamins ${token}`;
  const reserved = await bookFor(accounts, coach.id, reservedTeam, [
    { variantId: firstVariant.id, quantity: 2 },
    { variantId: secondVariant.id, quantity: 3 },
  ]);
  const checkedOut = await bookFor(accounts, coach.id, checkedOutTeam, [
    { variantId: firstVariant.id, quantity: 1 },
  ]);
  // The hub lists the five oldest reservations still to handle, and the run's
  // three projects share the database: put this test's two before whatever the
  // other tests left, so both are on the list.
  const oldest = await accounts.client.reservation.aggregate({
    where: { status: { in: ["RESERVED", "CHECKED_OUT"] } },
    _min: { createdAt: true },
  });
  const before = new Date(
    (oldest._min.createdAt?.getTime() ?? Date.now()) - 60_000,
  );
  await accounts.client.reservation.update({
    where: { id: reserved.id },
    data: { createdAt: before },
  });
  await accounts.client.reservation.update({
    where: { id: checkedOut.id },
    data: { createdAt: new Date(before.getTime() + 1_000) },
  });
  const now = new Date();
  await accounts.client.reservation.update({
    where: { id: checkedOut.id },
    data: {
      status: "CHECKED_OUT",
      checkedOutAt: now,
      checkedOutById: admin.id,
    },
  });
  const returned = await bookFor(accounts, coach.id, returnedTeam, [
    { variantId: secondVariant.id, quantity: 2 },
  ]);
  await accounts.client.reservation.update({
    where: { id: returned.id },
    data: {
      status: "RETURNED",
      checkedOutAt: now,
      checkedOutById: admin.id,
      returnedAt: now,
      returnedById: admin.id,
    },
  });
  await accounts.client.reservationLine.updateMany({
    where: { reservationId: returned.id },
    data: { returnedQty: 1 },
  });
  await setBookingWindow(accounts);
  const expected = await expectedCounters(accounts);

  await readyManage(page, admin);

  // The counters include the loss and the return the test just made.
  expect(expected.losses).toBeGreaterThan(0);
  expect(expected.returned).toBeGreaterThan(0);
  for (const [key, href] of [
    ["reserved", "/portal/manage/reservations"],
    ["checked-out", "/portal/manage/reservations?status=CHECKED_OUT"],
    ["returned", "/portal/manage/reservations?status=RETURNED"],
    ["losses", "/portal/manage/losses"],
  ] as const) {
    await expect(counter(page, key)).toHaveAttribute("href", href);
    await expect(counter(page, key)).toHaveAttribute(
      "data-count",
      String(expected[key]),
    );
  }

  const rows = main(page)
    .locator("[data-action-reservation]")
    .filter({ visible: true })
    .filter({ hasText: token });
  await expect(rows).toHaveCount(2);
  const reservedRow = rows.filter({ hasText: reservedTeam });
  const checkedOutRow = rows.filter({ hasText: checkedOutTeam });

  await expect(
    main(page).getByRole("heading", {
      level: 2,
      name: "Réservations à traiter",
    }),
  ).toBeVisible();
  await expect(reservedRow).toHaveAttribute("data-status", "RESERVED");
  await expect(reservedRow).toContainText(coachName);
  await expect(reservedRow).toContainText("5 pièces · 2 modèles");
  await expect(
    reservedRow.locator("[data-tone]").filter({ visible: true }),
  ).toHaveAttribute("data-tone", "information");
  await expect(
    reservedRow.getByRole("link", { name: "Marquer sorti" }),
  ).toHaveAttribute("href", `/portal/manage/reservations/${reserved.id}`);

  await expect(checkedOutRow).toHaveAttribute("data-status", "CHECKED_OUT");
  await expect(
    checkedOutRow.locator("[data-tone]").filter({ visible: true }),
  ).toHaveAttribute("data-tone", "warning");
  await expect(
    checkedOutRow.getByRole("link", { name: "Enregistrer le retour" }),
  ).toHaveAttribute("href", `/portal/manage/reservations/${checkedOut.id}`);

  // The sections stay links on a computer too, beside the table.
  await expect(manageSectionLink(page, "Équipes")).toBeVisible();

  // The action leads to the handout screen, where it is done.
  await checkedOutRow
    .getByRole("link", { name: "Enregistrer le retour" })
    .click();
  await expect(heading(page, checkedOutTeam)).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("each counter opens its list with the matching filter", async ({
  page,
  accounts,
}) => {
  const admin = await accounts.newUser({ role: "ADMIN" });
  await readyManage(page, admin);

  for (const [key, chip, url] of [
    ["reserved", "À remettre", "/portal/manage/reservations"],
    [
      "checked-out",
      "Sorties",
      "/portal/manage/reservations?status=CHECKED_OUT",
    ],
    ["returned", "Rendues", "/portal/manage/reservations?status=RETURNED"],
  ] as const) {
    await openManage(page);
    await counter(page, key).click();
    await expect(heading(page, "Réservations")).toBeVisible();
    await expect(page).toHaveURL(url);
    // The list has no status select: its statuses are chips, and the chosen
    // one carries aria-current (docs/DECISIONS.md, 058).
    await expect(
      main(page)
        .getByRole("link", { name: `${chip},` })
        .filter({ visible: true }),
    ).toHaveAttribute("aria-current", "page");
  }

  await openManage(page);
  await counter(page, "losses").click();
  await expect(heading(page, "Manquants ou abîmés")).toBeVisible();
  await expectNoSidewaysScroll(page);
});
