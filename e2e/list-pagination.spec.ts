// The other lists read one page at a time and come back to the same place.
// The accounts and reservations lists are the two the acceptance criteria name.
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { type Accounts, expect, signIn, test } from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const rows = (page: Page) =>
  main(page).getByRole("listitem").filter({ visible: true });

async function createAccounts(
  accounts: Accounts,
  token: string,
  count: number,
) {
  for (let index = 1; index <= count; index += 1) {
    await accounts.client.user.create({
      data: {
        name: `Pagination compte ${String(index).padStart(2, "0")} ${token}`,
        email: `pagination-${index}-${token}@example.com`,
        role: "COACH",
      },
    });
  }
}

test("the accounts list loads pages, keeps its filters and comes back", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await createAccounts(accounts, token, 25);
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));
  await page.goto(`/portal/manage/accounts?q=${token}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Comptes" }),
  ).toBeVisible();
  await expect(
    main(page)
      .getByPlaceholder("Nom ou adresse e-mail")
      .filter({ visible: true }),
  ).toHaveValue(token);

  await expect(rows(page)).toHaveCount(20);
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();

  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect(rows(page)).toHaveCount(25);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");

  const last = rows(page).filter({
    hasText: `Pagination compte 25 ${token}`,
  });
  await last.getByRole("link").click();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: `Pagination compte 25 ${token}`,
    }),
  ).toBeVisible();

  // The detail's own back link keeps the filters and the loaded pages.
  await main(page).getByRole("link", { name: "Retour aux comptes" }).click();
  await expect(
    main(page)
      .getByPlaceholder("Nom ou adresse e-mail")
      .filter({ visible: true }),
  ).toHaveValue(token);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(rows(page)).toHaveCount(25);
});

test("the admin reservations list loads pages and comes back", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const coach = await accounts.newUser({ role: "COACH" });
  const team = await accounts.newTeam({
    name: `Équipe pagination ${token}`,
    coachIds: [coach.id],
  });
  for (let index = 1; index <= 25; index += 1) {
    await accounts.client.reservation.create({
      data: {
        coachId: coach.id,
        teamId: team.id,
        teamName: `Pagination réservation ${String(index).padStart(2, "0")} ${token}`,
        submissionId: randomUUID(),
        confirmationResult: {},
      },
    });
  }
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));
  await page.goto(`/portal/manage/reservations?q=${token}&status=all`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Réservations" }),
  ).toBeVisible();
  await expect(
    main(page)
      .getByPlaceholder("Coach, équipe ou costume")
      .filter({ visible: true }),
  ).toHaveValue(token);

  const reservations = () =>
    main(page).locator("[data-reservation]").filter({ visible: true });
  await expect(reservations()).toHaveCount(20);
  expect(new URL(page.url()).searchParams.get("p")).toBeNull();

  await main(page)
    .getByRole("link", { name: "Voir plus" })
    .scrollIntoViewIfNeeded();
  await expect(reservations()).toHaveCount(25);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");

  const last = reservations().filter({
    hasText: `Pagination réservation 25 ${token}`,
  });
  await last
    .getByRole("link", {
      name: `Pagination réservation 25 ${token}`,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: `Pagination réservation 25 ${token}`,
    }),
  ).toBeVisible();

  await main(page)
    .getByRole("link", { name: "Retour aux réservations" })
    .click();
  await expect(
    main(page)
      .getByPlaceholder("Coach, équipe ou costume")
      .filter({ visible: true }),
  ).toHaveValue(token);
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(reservations()).toHaveCount(25);
});
