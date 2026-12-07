// The loan journey end to end: a coach books costumes through the basket, an
// admin checks the reservation out at the handout, then records a return
// where one piece is missing. The missing piece leaves the stock, the
// history shows it with the date and the admin, and the losses list names it
// (docs/TECHNICAL_PLAN.md, "Stock rules"; docs/DECISIONS.md, 010 and 028).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  type Accounts,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  openManage,
  reservationsLink,
  signIn,
  signOut,
  test,
  toast,
} from "./support/test.ts";

const main = (page: Page) => page.getByRole("main");
const dialog = (page: Page) => page.locator("[data-slot='dialog-content']");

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

test("a booked, checked-out reservation is returned with one piece missing", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const modelName = `Tutus du gala ${token}`;
  const sizeLabel = "7 ans";
  const teamName = `Poussines — pirates ${token}`;
  await openBookingWindow(accounts);
  // Custom labels: a test model must not add a standard size another
  // end-to-end test reads from the shared database
  // (docs/lessons-learned.md, L21).
  const model = await accounts.client.costumeModel.create({
    data: { name: modelName, category: "BOTTOM" },
  });
  const variant = await accounts.client.variant.create({
    data: {
      costumeModelId: model.id,
      sizeValue: "7",
      sizeType: "AGE",
      sortOrder: 0,
      totalQty: 6,
      availableQty: 6,
    },
  });
  const coach = await accounts.newUser({ role: "COACH" });
  const coachName = `Aline Martin ${token}`;
  await accounts.client.user.update({
    where: { id: coach.id },
    data: { name: coachName },
  });
  const team = await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  const admin = await accounts.newUser({ role: "ADMIN" });

  // Booking, through the basket as a coach does it.
  await signIn(page, { ...coach, name: coachName });
  await page.goto(`/portal/catalogue/${model.id}`);
  const row = main(page).getByRole("listitem").filter({ hasText: sizeLabel });
  await row.getByLabel("Quantité").fill("2");
  await row
    .getByRole("button", { name: `Ajouter ${sizeLabel} au panier` })
    .click();
  await expect(
    toast(page, `Ajouté au panier : ${sizeLabel} × 2.`).last(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Voir le panier" }).click();
  await expect(
    main(page).getByRole("heading", { level: 1, name: "Panier" }),
  ).toBeVisible();
  await page.getByLabel("Équipe", { exact: true }).selectOption(team.id);
  await page.getByRole("button", { name: "Confirmer le panier" }).click();
  await expect(main(page).locator('[data-result="booked"]')).toBeVisible();
  const reservation = await accounts.client.reservation.findFirstOrThrow({
    where: { teamName, coachId: coach.id },
  });
  expect(reservation.status).toBe("RESERVED");
  await signOut(page);

  // The handout: the admin finds the team and checks the reservation out.
  await signIn(page, admin);
  await openManage(page);
  await main(page).getByRole("link", { name: "Réservations" }).click();
  await page.getByLabel("Rechercher").fill(teamName);
  await page.getByRole("button", { name: "Rechercher" }).click();
  await main(page).getByRole("link", { name: teamName }).click();
  await expect(
    main(page).getByRole("heading", { level: 1, name: teamName }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Marquer sorti" }).click();
  await dialog(page).getByRole("button", { name: "Marquer sorti" }).click();
  await expect(toast(page, "Réservation marquée sortie.").last()).toBeVisible();
  await expect(page.getByText(`par ${admin.name}`)).toBeVisible();
  // The stack (this toast and the ones before it) covers the buttons below.
  await closeToasts(page);

  // The return form shows every line, entered as all came back.
  const answer = main(page).locator("[data-return-line]");
  await expect(answer).toHaveCount(1);
  const answerInput = answer.getByLabel("Quantité rendue");
  await expect(answerInput).toHaveValue("2");

  // A cleared field is no answer: an empty value cannot be recorded as
  // "nothing came back". The form stays up and nothing is asked yet.
  await answerInput.fill("");
  await page.getByRole("button", { name: "Enregistrer le retour" }).click();
  await expect(
    toast(
      page,
      "Indiquez pour chaque ligne le nombre de pièces rendues, en entier.",
    ).last(),
  ).toBeVisible();
  await expect(answerInput).toBeVisible();

  // The error toast covers the button to try again: close it first.
  await closeToasts(page);
  await answerInput.fill("1");
  await page.getByRole("button", { name: "Enregistrer le retour" }).click();

  // One piece did not come back. The summary names it; dismissing the
  // question changes nothing.
  await expect(
    page.getByText(
      `Manquant ou abîmé dans « ${teamName} » : ${modelName} — taille ${sizeLabel} : 1 sur 2.`,
    ),
  ).toBeVisible();
  await dialog(page).getByRole("button", { name: "Annuler" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(answerInput).toBeVisible();
  expect(
    (
      await accounts.client.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
      })
    ).status,
  ).toBe("CHECKED_OUT");
  expect(
    (
      await accounts.client.reservationLine.findFirstOrThrow({
        where: { reservationId: reservation.id },
      })
    ).returnedQty,
  ).toBeNull();
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: variant.id },
      })
    ).totalQty,
  ).toBe(6);

  // A failure closes the question too, so the toast is not left inert under
  // the open modal and can be closed.
  const returnRoute = "**/portal/manage/reservations/*";
  await page.route(returnRoute, (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await answerInput.fill("1");
  await page.getByRole("button", { name: "Enregistrer le retour" }).click();
  await dialog(page)
    .getByRole("button", { name: "Enregistrer le retour" })
    .click();
  await expect(dialog(page)).toBeHidden();
  await expect(
    toast(page, "L’opération a échoué. Réessayez.").last(),
  ).toBeVisible();
  await closeToasts(page);
  await page.unroute(returnRoute);

  // Confirmed, the return closes the reservation and the missing piece
  // leaves the stock.
  await answerInput.fill("1");
  await page.getByRole("button", { name: "Enregistrer le retour" }).click();
  await dialog(page)
    .getByRole("button", { name: "Enregistrer le retour" })
    .click();
  await expect(
    toast(page, "Retour enregistré. 1 pièce retirée du stock.").last(),
  ).toBeVisible();
  expect(
    (
      await accounts.client.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
      })
    ).status,
  ).toBe("RETURNED");
  expect(
    await accounts.client.reservationLine.findFirstOrThrow({
      where: { reservationId: reservation.id },
    }),
  ).toMatchObject({ returnedQty: 1 });
  // One piece is available again, one left the stock for good.
  expect(
    await accounts.client.variant.findUniqueOrThrow({
      where: { id: variant.id },
    }),
  ).toMatchObject({ availableQty: 5, totalQty: 5 });

  // The history shows the returned quantity, the missing one, the date and
  // the admin.
  await expect(main(page).locator("[data-status]").first()).toHaveAttribute(
    "data-status",
    "RETURNED",
  );
  await expect(
    main(page).locator("[data-tone]").filter({ visible: true }).first(),
  ).toHaveAttribute("data-tone", "success");
  // One paragraph tells both events, starting with the checkout.
  await expect(page.getByText(/^Sortie le/)).toBeVisible();
  await expect(
    page.getByText(new RegExp(`Rendue le .* par ${admin.name}\\.`)),
  ).toBeVisible();
  await expect(
    main(page).getByText("Rendues : 1 · manquant ou abîmé : 1"),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The losses list names what did not come back. It may hold other tests'
  // losses too: every project of the run shares one database
  // (docs/lessons-learned.md, L21), so the token tells them apart.
  await openManage(page);
  await main(page).getByRole("link", { name: "Manquants ou abîmés" }).click();
  await expect(
    main(page).getByRole("heading", { level: 1, name: "Manquants ou abîmés" }),
  ).toBeVisible();
  // The list reads one page at a time: search this test's costume.
  await main(page)
    .getByPlaceholder("Costume, équipe ou coach")
    .filter({ visible: true })
    .fill(modelName);
  await main(page)
    .getByRole("button", { name: "Rechercher" })
    .filter({ visible: true })
    .click();
  const loss = main(page)
    .locator("[data-loss]")
    .filter({ hasText: `${modelName} — taille ${sizeLabel}` });
  await expect(loss).toHaveCount(1);
  await expect(loss).toContainText(`${modelName} — taille ${sizeLabel}`);
  await expect(loss).toContainText(`« ${teamName} »`);
  await expect(loss).toContainText(`coach ${coachName}`);
  await expect(loss).toContainText(`par ${admin.name}`);
  await expect(loss.locator('[data-tone="danger"]')).toHaveText(
    "Manquant ou abîmé",
  );
  await expectNoSidewaysScroll(page);

  // The coach sees the same history on their own reservations.
  await signOut(page);
  await signIn(page, { ...coach, name: coachName });
  await reservationsLink(page).click();
  // A returned reservation is history: the list keeps it on its « Terminées »
  // tab, not on the one it opens (docs/design/redesign/README.md, My
  // reservations).
  await page.getByRole("link", { name: /^Terminées,/ }).click();
  const card = main(page).locator(`[data-reservation="${reservation.id}"]`);
  await expect(card).toHaveAttribute("data-status", "RETURNED");
  await expect(card).toContainText("Rendue le");
  await expect(card).toContainText("2 pièces");
  // A phone's card holds the lines; a computer shows them in the detail panel
  // beside the list, so read whichever one this screen shows
  // (docs/lessons-learned.md, L6).
  await expect(
    main(page)
      .getByText("Rendues : 1 · Manquantes ou abîmées : 1")
      .filter({ visible: true }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});
