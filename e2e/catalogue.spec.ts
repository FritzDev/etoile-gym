// Managing the catalogue from an admin's phone and computer: models, sizes,
// quantities, archiving, the label of an archived size, and the new model's
// steps.
import { randomBytes, randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import {
  type Accounts,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  manageSectionLink,
  openManage,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const cataloguePath = "/portal/manage/catalogue";
const main = (page: Page) => page.getByRole("main");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
// The title alone: a one-letter size such as « S » also appears in the words
// of the card.
const variantCard = (page: Page, label: string) =>
  main(page)
    .getByRole("listitem")
    .filter({
      has: page.locator("p.font-medium", {
        hasText: new RegExp(`^${label}$`),
      }),
    });
const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true }).filter({ visible: true });
const quantity = (card: Locator, kind: "total" | "available" | "out") =>
  card.locator(`[data-quantity="${kind}"]`);
// Next.js keeps earlier toasts too: the newest one is the interesting one.
const shown = (page: Page, text: string) => toast(page, text).last();
const primary = (page: Page) => page.getByTestId("new-article-primary");

// The detail screen is a page on a computer and three tabs on a phone. A tab
// that is not shown is a no-op, so the same flow runs at both widths.
async function showTab(page: Page, name: "Infos" | "Tailles" | "Archivage") {
  const tab = main(page).getByRole("tab", { name, exact: true });
  if (await tab.isVisible()) {
    // A tap can be lost while the screen is still settling: tap again until
    // the tab is selected (docs/lessons-learned.md, L29).
    await expect(async () => {
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true", {
        timeout: 500,
      });
    }).toPass();
  }
}

async function sizeCard(page: Page, label: string) {
  await showTab(page, "Tailles");
  return variantCard(page, label);
}

const confirmDialog = (page: Page) =>
  page.locator("[data-slot='dialog-content']");

// Archiving asks first: the card's button opens the confirmation and the
// sheet's own button runs it. Restoring a size stays one tap.
async function archiveSize(page: Page, label: string) {
  await (await sizeCard(page, label))
    .getByRole("button", { name: "Archiver la taille", exact: true })
    .click();
  const dialog = confirmDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(label);
  // A toast can sit over the sheet's buttons on a phone
  // (docs/lessons-learned.md, L29).
  await closeToasts(page);
  await dialog
    .getByRole("button", { name: "Archiver la taille", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await expect(shown(page, "Taille archivée.")).toBeVisible();
}

// On a phone the new model is three steps; on a computer one page. « Continuer »
// only exists on the phone, so this advances the phone and does nothing on a
// computer, where every section is already shown.
async function goOn(page: Page) {
  const next = primary(page);
  if ((await next.textContent())?.trim() === "Continuer") {
    await next.click();
  }
}

// An invented article photo: a plain gradient, never a person.
async function articleJpeg(colour: { r: number; g: number; b: number }) {
  return sharp({
    create: {
      width: 1200,
      height: 900,
      channels: 3,
      background: colour,
    },
  })
    .jpeg()
    .toBuffer();
}

// A phone photo larger than the host's request limit: the browser must shrink
// it before sending it.
async function largePhonePhoto() {
  const width = 3000;
  const height = 2250;
  return sharp(randomBytes(width * height * 3), {
    raw: { width, height, channels: 3 },
  })
    .jpeg({ quality: 92 })
    .toBuffer();
}

async function signedInAdmin(page: Page, accounts: Accounts) {
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  return admin;
}

async function openCatalogue(page: Page) {
  await openManage(page);
  // The Catalogue section holds the articles: the hub's heading is not a link.
  await manageSectionLink(page, "Articles").click();
  await expect(heading(page, "Articles")).toBeVisible();
}

async function newModel(page: Page, name: string) {
  await main(page).getByRole("link", { name: "Ajouter un article" }).click();
  await expect(heading(page, "Nouvel article")).toBeVisible();
  await field(page, "Nom").fill(name);
  await page.getByRole("radio", { name: "Hauts" }).check();
}

test("an admin keeps the catalogue, its stock and its archived sizes", async ({
  page,
  accounts,
}) => {
  await signedInAdmin(page, accounts);
  await openCatalogue(page);

  // A blank name is refused before anything is saved, at every width.
  await main(page).getByRole("link", { name: "Ajouter un article" }).click();
  await expect(heading(page, "Nouvel article")).toBeVisible();
  await primary(page).click();
  await expect(shown(page, "Saisissez un nom.")).toBeVisible();
  // The toast covers the colour list on a phone (docs/lessons-learned.md, L29).
  await closeToasts(page);

  // Invisible characters and a no-break space disappear from the name.
  await field(page, "Nom").fill("  Tutus\u200B d’essai ");
  await page.getByRole("radio", { name: "Hauts" }).check();
  await page.getByRole("checkbox", { name: "Rouge", exact: true }).check();
  await page
    .getByRole("checkbox", { name: "Bleu marine", exact: true })
    .check();
  // The sizes step: a size is chosen from the list, never typed.
  await goOn(page);
  await field(page, "Type de taille").selectOption("AGE");
  await field(page, "Taille").selectOption("7");
  await field(page, "Stock total").fill("5");
  // Enter in the size row adds it; it must not send the form (which would
  // create an article without the size, or move to the photos on a phone).
  await field(page, "Stock total").press("Enter");
  await expect(
    main(page)
      .getByRole("listitem")
      .filter({ hasText: "7 ans" })
      .filter({ visible: true }),
  ).toBeVisible();
  await goOn(page);
  await primary(page).click();

  await expect(shown(page, "Article créé.")).toBeVisible();
  await expect(heading(page, "Tutus d’essai")).toBeVisible();
  const modelId = new URL(page.url()).pathname.split("/").at(-1) ?? "";
  expect(modelId).toMatch(/^[0-9a-f-]{36}$/);
  await expectNoSidewaysScroll(page);

  // The size added in the new form is on the model, with all of it available.
  const created = await sizeCard(page, "7 ans");
  await expect(created).toBeVisible();
  await expect(quantity(created, "total")).toHaveText("5");
  await expect(quantity(created, "available")).toHaveText("5");
  await expect(quantity(created, "out")).toHaveText("0");

  // The tabs answer the arrow keys, as the tabs pattern says they should.
  // Reading the size card above left the Tailles tab selected.
  const taillesTab = main(page).getByRole("tab", {
    name: "Tailles",
    exact: true,
  });
  if (await taillesTab.isVisible()) {
    await taillesTab.focus();
    await expect(taillesTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    const infosTab = main(page).getByRole("tab", {
      name: "Infos",
      exact: true,
    });
    await expect(infosTab).toBeFocused();
    await expect(infosTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowRight");
    await expect(taillesTab).toBeFocused();
    await expect(taillesTab).toHaveAttribute("aria-selected", "true");
  }

  // The model itself can be edited, its colours included.
  await showTab(page, "Infos");
  await field(page, "Nom").fill("Tutus d’essai modifiés");
  await page.getByRole("radio", { name: "Robes & combis" }).check();
  await page
    .getByRole("checkbox", { name: "Bleu marine", exact: true })
    .uncheck();
  await page.getByRole("checkbox", { name: "Vert", exact: true }).check();
  await button(page, "Enregistrer").click();
  await expect(shown(page, "Article enregistré.")).toBeVisible();
  await expect(heading(page, "Tutus d’essai modifiés")).toBeVisible();
  await expect(
    main(page).getByText("Couleurs : Rouge, Vert", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Vert", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Bleu marine", exact: true }),
  ).not.toBeChecked();
  await expectNoSidewaysScroll(page);

  // A quantity edit changes both quantities by the difference.
  const card = await sizeCard(page, "7 ans");
  await card.getByRole("button", { name: "Modifier la taille" }).click();
  await card.getByLabel("Stock total").fill("3");
  // The stack of earlier toasts sits over the form on a phone; clear it
  // before the save (docs/lessons-learned.md, L29), and give a server action
  // on a loaded CI runner its own longer wait (L38).
  await closeToasts(page);
  await card.getByRole("button", { name: "Enregistrer" }).click();
  await expect(shown(page, "Taille enregistrée.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(quantity(await sizeCard(page, "7 ans"), "total")).toHaveText(
    "3",
  );
  await expect(quantity(await sizeCard(page, "7 ans"), "available")).toHaveText(
    "3",
  );

  // A reservation lands while the form is open: saving keeps it. Wait for
  // the previous save's refresh to settle and clear its toast before
  // reopening the form, so the click is not lost to a render replacing it.
  await closeToasts(page);
  await page.waitForLoadState("networkidle");
  const edited = await sizeCard(page, "7 ans");
  await edited.getByRole("button", { name: "Modifier la taille" }).click();
  await expect(edited.getByLabel("Stock total")).toBeVisible();
  const variant = await accounts.client.variant.findFirstOrThrow({
    where: { articleModelId: modelId, sizeValue: "7" },
  });
  await accounts.client.variant.update({
    where: { id: variant.id },
    data: { availableQty: 1 },
  });
  await edited.getByLabel("Stock total").fill("5");
  await closeToasts(page);
  await edited.getByRole("button", { name: "Enregistrer" }).click();
  await expect(shown(page, "Taille enregistrée.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(quantity(await sizeCard(page, "7 ans"), "total")).toHaveText(
    "5",
  );
  await expect(quantity(await sizeCard(page, "7 ans"), "available")).toHaveText(
    "3",
  );
  await expect(quantity(await sizeCard(page, "7 ans"), "out")).toHaveText("2");

  // The total cannot drop under what is reserved, and the message says why.
  // Settle the previous save's refresh and clear its toast first, as before
  // the last reopening: a click during the refresh is lost (docs/lessons-learned.md, L29).
  await closeToasts(page);
  await page.waitForLoadState("networkidle");
  const tooLow = await sizeCard(page, "7 ans");
  await tooLow.getByRole("button", { name: "Modifier la taille" }).click();
  await expect(tooLow.getByLabel("Stock total")).toBeVisible();
  await tooLow.getByLabel("Stock total").fill("1");
  // The earlier saves left a stack of toasts over the form on a phone; clear
  // it so the refusal's own toast is the one on screen
  // (docs/lessons-learned.md, L29).
  await closeToasts(page);
  await tooLow.getByRole("button", { name: "Enregistrer" }).click();
  await expect(
    toast(
      page,
      "Impossible : 2 pièces en réservation. Le stock total ne peut pas descendre sous 2.",
    ),
  ).toBeVisible();
  await expect(quantity(await sizeCard(page, "7 ans"), "total")).toHaveText(
    "5",
  );
  await (await sizeCard(page, "7 ans"))
    .getByRole("button", { name: "Annuler" })
    .click();

  // A size is archived, not deleted, and comes back with its stock. The list
  // shows the active sizes by default: the archived one leaves it, and is read
  // only when the status filter asks for it. Archiving asks first; keeping the
  // size changes nothing.
  const sizeDialog = confirmDialog(page);
  await (await sizeCard(page, "7 ans"))
    .getByRole("button", { name: "Archiver la taille" })
    .click();
  await expect(sizeDialog).toBeVisible();
  await expect(sizeDialog).toContainText("Archiver cette taille ?");
  await expect(sizeDialog).toContainText("7 ans");
  await sizeDialog.getByRole("button", { name: "Garder", exact: true }).click();
  await expect(sizeDialog).toBeHidden();
  expect(
    (
      await accounts.client.variant.findUniqueOrThrow({
        where: { id: variant.id },
      })
    ).archivedAt,
  ).toBeNull();
  await expect(await sizeCard(page, "7 ans")).toBeVisible();
  await archiveSize(page, "7 ans");
  await expect(variantCard(page, "7 ans")).toHaveCount(0);
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("archived");
  const archived = await sizeCard(page, "7 ans");
  await expect(archived).toContainText("Archivée");
  await expect(quantity(archived, "total")).toHaveText("5");
  await archived.getByRole("button", { name: "Restaurer la taille" }).click();
  await expect(shown(page, "Taille restaurée.")).toBeVisible();
  await expect(variantCard(page, "7 ans")).toHaveCount(0);
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("");
  await expect(await sizeCard(page, "7 ans")).toBeVisible();

  // Its size cannot make a second variant while it is archived. The message
  // offers to restore it instead.
  await archiveSize(page, "7 ans");
  await field(page, "Type de taille").selectOption("AGE");
  await field(page, "Taille").selectOption("7");
  await field(page, "Ordre").fill("1");
  await field(page, "Stock total").fill("1");
  await button(page, "Ajouter la taille").click();

  await expect(
    main(page).getByText(
      "La taille « 7 ans » existe déjà mais elle est archivée. Restaurez-la pour la réutiliser.",
    ),
  ).toBeVisible();
  await button(page, "Restaurer la taille « 7 ans »").click();
  await expect(
    shown(page, "Taille restaurée. Elle est de nouveau dans le catalogue."),
  ).toBeVisible();

  // Restored, the same size is refused as a duplicate.
  await field(page, "Type de taille").selectOption("AGE");
  await field(page, "Taille").selectOption("7");
  await field(page, "Ordre").fill("1");
  await field(page, "Stock total").fill("1");
  await button(page, "Ajouter la taille").click();
  await expect(
    shown(page, "Cette taille existe déjà pour cet article."),
  ).toBeVisible();

  // A photo can be added, replaced and removed from a phone. The screen says
  // that no photo may show a person.
  await showTab(page, "Infos");
  await expect(
    main(page)
      .getByText(
        "Aucune photo ne doit montrer une personne. Cadrez l’article seul.",
      )
      .filter({ visible: true }),
  ).toBeVisible();
  const photoInput = main(page)
    .locator('input[type="file"]')
    .filter({ visible: true });
  const largePhoto = await largePhonePhoto();
  // The host refuses a request above about 4.5 MB; the browser shrinks this one.
  expect(largePhoto.byteLength).toBeGreaterThan(4 * 1024 * 1024);
  await photoInput.setInputFiles({
    name: "article.jpg",
    mimeType: "image/jpeg",
    buffer: largePhoto,
  });
  await button(page, "Enregistrer la photo").click();
  await expect(shown(page, "Photo enregistrée.")).toBeVisible();
  const preview = main(page).getByTestId("photo-preview");
  const fullPhoto = preview.locator('img[data-photo="full"]');
  await expect(fullPhoto).toBeVisible();
  const firstSrc = await fullPhoto.getAttribute("src");
  expect(firstSrc).toMatch(/^\/api\/photos\/[0-9a-f-]{36}\/full$/);
  await expect
    .poll(() =>
      fullPhoto.evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  const firstPhotoKey = (
    await accounts.client.articleModel.findUniqueOrThrow({
      where: { id: modelId },
    })
  ).photoKey;
  expect(firstPhotoKey).not.toBeNull();
  await closeToasts(page);

  await photoInput.setInputFiles({
    name: "article-remplace.jpg",
    mimeType: "image/jpeg",
    buffer: await articleJpeg({ r: 200, g: 120, b: 30 }),
  });
  await button(page, "Enregistrer la photo").click();
  await expect(shown(page, "Photo enregistrée.")).toBeVisible();
  await expect
    .poll(() => preview.locator('img[data-photo="full"]').getAttribute("src"))
    .not.toBe(firstSrc);
  const secondPhotoKey = (
    await accounts.client.articleModel.findUniqueOrThrow({
      where: { id: modelId },
    })
  ).photoKey;
  expect(secondPhotoKey).not.toBe(firstPhotoKey);
  await closeToasts(page);

  await button(page, "Supprimer la photo").click();
  const dialog = page.locator("[data-slot='dialog-content']");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Supprimer la photo" }).click();
  await expect(shown(page, "Photo supprimée.")).toBeVisible();
  await expect(preview.locator('[data-photo="placeholder"]')).toBeVisible();
  expect(
    (
      await accounts.client.articleModel.findUniqueOrThrow({
        where: { id: modelId },
      })
    ).photoKey,
  ).toBeNull();
  await closeToasts(page);

  // Archiving a model leaves its sizes alone, and the model can be restored.
  // Archiving asks first; keeping the article changes nothing.
  await showTab(page, "Archivage");
  const modelDialog = confirmDialog(page);
  await button(page, "Archiver l’article").click();
  await expect(modelDialog).toBeVisible();
  await expect(modelDialog).toContainText("Archiver cet article ?");
  await expect(modelDialog).toContainText("Tutus d’essai modifiés");
  await modelDialog
    .getByRole("button", { name: "Garder", exact: true })
    .click();
  await expect(modelDialog).toBeHidden();
  expect(
    (
      await accounts.client.articleModel.findUniqueOrThrow({
        where: { id: modelId },
      })
    ).archivedAt,
  ).toBeNull();
  await button(page, "Archiver l’article").click();
  await expect(modelDialog).toBeVisible();
  await closeToasts(page);
  await modelDialog
    .getByRole("button", { name: "Archiver l’article", exact: true })
    .click();
  // The sheet is still closing when the toast shows: let it leave first.
  await expect(modelDialog).toBeHidden();
  await expect(shown(page, "Article archivé.")).toBeVisible();
  await expect(
    main(page)
      .getByText(/· Archivé/)
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(await sizeCard(page, "7 ans")).toBeVisible();
  await expect(button(page, "Ajouter la taille")).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Restoring from the model's own page keeps its one-tap flow: no question,
  // and the screen comes back unarchived.
  await showTab(page, "Archivage");
  await closeToasts(page);
  await button(page, "Restaurer l’article").click();
  await expect(shown(page, "Article restauré.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(confirmDialog(page)).toBeHidden();
  await expect(
    main(page)
      .getByText(/· Archivé/)
      .filter({ visible: true }),
  ).toHaveCount(0);
  // Archive it again through the question, so the list's menu restores it
  // below.
  await closeToasts(page);
  await button(page, "Archiver l’article").click();
  await expect(modelDialog).toBeVisible();
  await closeToasts(page);
  await modelDialog
    .getByRole("button", { name: "Archiver l’article", exact: true })
    .click();
  // The sheet is still closing when the toast shows: let it leave first.
  await expect(modelDialog).toBeHidden();
  await expect(shown(page, "Article archivé.")).toBeVisible();
  await expect(
    main(page)
      .getByText(/· Archivé/)
      .filter({ visible: true }),
  ).toBeVisible();

  await main(page).getByRole("link", { name: "Retour aux articles" }).click();
  await expect(heading(page, "Articles")).toBeVisible();
  // The list shows the active models by default: ask for the archived ones.
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("archived");
  // Wait for the status to reach the address before typing: the fields follow
  // the address, so a term typed while the list is still loading the archived
  // models would be reset by that navigation (docs/lessons-learned.md, L52).
  await expect
    .poll(() => new URL(page.url()).searchParams.get("state"))
    .toBe("archived");
  await main(page)
    .getByPlaceholder("Nom de l’article")
    .filter({ visible: true })
    .fill("Tutus d’essai modifiés");
  await main(page)
    .getByPlaceholder("Nom de l’article")
    .filter({ visible: true })
    .press("Enter");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("q"))
    .toBe("Tutus d’essai modifiés");
  const archivedRow = main(page).locator(
    `a[href^="/portal/manage/catalogue/${modelId}"]`,
  );
  await expect(archivedRow).toContainText("Archivé");

  // Archived rows leave the active list, and are restorable from their menu
  // without losing the filter.
  await main(page)
    .getByRole("button", {
      name: "Actions pour l’article Tutus d’essai modifiés",
    })
    .click();
  await page.getByRole("menuitem", { name: "Restaurer" }).click();
  await expect(shown(page, "Article restauré.")).toBeVisible();
  await expect(archivedRow).toHaveCount(0);
  await expect(
    main(page).getByLabel("Statut").filter({ visible: true }),
  ).toHaveValue("archived");

  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("");
  // A full server render of the filtered list can pass 5 s on a loaded runner
  // (docs/lessons-learned.md, L38).
  await expect(
    main(page).locator(`a[href^="/portal/manage/catalogue/${modelId}"]`),
  ).toBeVisible({ timeout: 15_000 });
});

test("the new article form keeps what was typed and sends its photo", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Tutus photo ${token}`;
  await signedInAdmin(page, accounts);
  await openCatalogue(page);

  await main(page).getByRole("link", { name: "Ajouter un article" }).click();
  await expect(heading(page, "Nouvel article")).toBeVisible();
  await field(page, "Nom").fill(name);
  await page.getByRole("radio", { name: "Hauts" }).check();
  await page.getByRole("checkbox", { name: "Rouge", exact: true }).check();

  // The catalogue preview, on a computer only, follows what is typed.
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await expect(main(page).getByText(name, { exact: true })).toBeVisible();
  }

  // Going on then back keeps the information typed on the first step.
  await goOn(page);
  const back = page.getByRole("button", { name: "Retour", exact: true });
  if (await back.isVisible()) {
    await back.click();
    await expect(field(page, "Nom")).toHaveValue(new RegExp(name));
    await expect(page.getByRole("radio", { name: "Hauts" })).toBeChecked();
    await goOn(page);
  }

  // A size, then the photo step.
  await field(page, "Type de taille").selectOption("AGE");
  await field(page, "Taille").selectOption("8");
  await field(page, "Stock total").fill("4");
  await button(page, "Ajouter cette taille").click();
  await goOn(page);

  const photoInput = main(page)
    .locator('input[type="file"]')
    .filter({ visible: true });
  const photo = {
    name: "article.jpg",
    mimeType: "image/jpeg",
    buffer: await articleJpeg({ r: 80, g: 130, b: 200 }),
  };
  await photoInput.setInputFiles(photo);
  await closeToasts(page);
  // Removing the photo empties the field too: a browser reports no change when
  // the file it still holds is picked again.
  await button(page, "Retirer la photo choisie").click();
  await expect(photoInput).toHaveValue("");
  await photoInput.setInputFiles(photo);
  await primary(page).click();

  await expect(shown(page, "Article créé.")).toBeVisible();
  await expect(shown(page, "Photo enregistrée.")).toBeVisible();
  await expect(heading(page, name)).toBeVisible();
  const modelId = new URL(page.url()).pathname.split("/").at(-1) ?? "";
  const created = await accounts.client.articleModel.findUniqueOrThrow({
    where: { id: modelId },
  });
  expect(created.photoKey).not.toBeNull();
  await showTab(page, "Infos");
  await expect(
    main(page).getByTestId("photo-preview").locator('img[data-photo="full"]'),
  ).toBeVisible();
});

// selectOption() sends `input` and `change` in one go. A real choice lets the
// page render between them, which once undid it, so this one uses the keyboard.
test("a size chosen by hand in the new article form stays chosen", async ({
  page,
  accounts,
}) => {
  await signedInAdmin(page, accounts);
  await openCatalogue(page);
  await newModel(page, "Essai des tailles");
  await goOn(page);

  await field(page, "Type de taille").press("l");
  await expect(field(page, "Type de taille")).toHaveValue("LETTER");
  await field(page, "Taille").press("m");
  await expect(field(page, "Taille")).toHaveValue("M");
});

test("the new article form starts again after an article is created", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Tutus remis à zéro ${token}`;
  await signedInAdmin(page, accounts);
  await openCatalogue(page);

  await main(page).getByRole("link", { name: "Ajouter un article" }).click();
  await expect(heading(page, "Nouvel article")).toBeVisible();
  await field(page, "Nom").fill(name);
  await page.getByRole("radio", { name: "Hauts" }).check();
  await page.getByRole("checkbox", { name: "Rouge", exact: true }).check();
  await goOn(page);
  await field(page, "Type de taille").selectOption("AGE");
  await field(page, "Taille").selectOption("9");
  await field(page, "Stock total").fill("2");
  await button(page, "Ajouter cette taille").click();
  await goOn(page);
  const photoInput = main(page)
    .locator('input[type="file"]')
    .filter({ visible: true });
  await photoInput.setInputFiles({
    name: "article.jpg",
    mimeType: "image/jpeg",
    buffer: await articleJpeg({ r: 60, g: 110, b: 190 }),
  });
  await closeToasts(page);
  await primary(page).click();
  await expect(shown(page, "Article créé.")).toBeVisible();
  await expect(heading(page, name)).toBeVisible();

  // Back to the form through the app's own links: Next.js keeps the page left
  // behind, with its state, so it must not show the article just created nor
  // stay locked on « Création… ».
  await main(page).getByRole("link", { name: "Retour aux articles" }).click();
  await expect(heading(page, "Articles")).toBeVisible();
  await main(page).getByRole("link", { name: "Ajouter un article" }).click();
  await expect(heading(page, "Nouvel article")).toBeVisible();

  const next = primary(page);
  await expect(next).toBeEnabled();
  await expect(next).toHaveText(/^(Continuer|Créer l’article)$/);
  await expect(field(page, "Nom")).toHaveValue("");
  await expect(
    page.getByRole("radio", { name: "Hauts" }).filter({ visible: true }),
  ).not.toBeChecked();
  await expect(
    page
      .getByRole("checkbox", { name: "Rouge", exact: true })
      .filter({ visible: true }),
  ).not.toBeChecked();
  // The phone comes back on the first step, as a new article starts.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await expect(main(page).getByText("Étape 1 sur 3")).toBeVisible();
  }

  // Its size and its photo are gone: fill the first step only to reach the
  // next ones, and find the sizes list empty and the photo prompt back. No
  // category is checked by default: choose one to move on.
  await field(page, "Nom").fill(`${name} bis`);
  await page
    .getByRole("radio", { name: "Hauts" })
    .filter({ visible: true })
    .check();
  await goOn(page);
  await expect(
    main(page)
      .getByText(
        "Aucune taille pour l’instant. Vous pourrez aussi en ajouter après la création.",
        { exact: true },
      )
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("listitem").filter({ hasText: "9 ans" }),
  ).toHaveCount(0);
  await goOn(page);
  await expect(
    main(page)
      .getByText("Prendre une photo", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("button", { name: "Retirer la photo choisie" }),
  ).toHaveCount(0);
});

test("a running creation keeps the article form locked when the admin leaves", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Tutus en attente ${token}`;
  await signedInAdmin(page, accounts);
  await openCatalogue(page);

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/portal/manage/catalogue/new",
    async (route) => {
      if (route.request().method() === "POST") {
        await held;
      }
      await route.continue();
    },
  );

  await main(page).getByRole("link", { name: "Ajouter un article" }).click();
  await expect(heading(page, "Nouvel article")).toBeVisible();
  await field(page, "Nom").fill(name);
  await page.getByRole("radio", { name: "Hauts" }).check();
  // On a phone the creation is the last step's button.
  await goOn(page);
  await goOn(page);
  await closeToasts(page);
  await primary(page).click();
  await expect(primary(page)).toBeDisabled();
  await expect(primary(page)).toHaveText("Création…");

  // The admin goes elsewhere while the creation is still running, then comes
  // back to the kept page with the browser's back button.
  await page
    .getByRole("link", { name: "Etoile Gym Espace comité" })
    .filter({ visible: true })
    .click();
  await expect(heading(page, "Accueil")).toBeVisible();
  await page.goBack();
  await expect(heading(page, "Nouvel article")).toBeVisible();
  await expect(primary(page)).toBeDisabled();
  await expect(primary(page)).toHaveText("Création…");

  // The answer starts the page again, and does not move an admin who left.
  release();
  await expect(shown(page, "Article créé.")).toBeVisible();
  await expect(page).toHaveURL("/portal/manage/catalogue/new");
  await expect(primary(page)).toBeEnabled();
  await expect(field(page, "Nom")).toHaveValue("");
  await expect(
    accounts.client.articleModel.findFirstOrThrow({ where: { name } }),
  ).resolves.toMatchObject({ name });

  await page.unroute((url) => url.pathname === "/portal/manage/catalogue/new");
  await closeToasts(page);
});

test("a creation that answers after the admin left starts the form again", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const name = `Tutus partis ${token}`;
  await signedInAdmin(page, accounts);
  await openCatalogue(page);

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/portal/manage/catalogue/new",
    async (route) => {
      if (route.request().method() === "POST") {
        await held;
      }
      await route.continue();
    },
  );

  await main(page).getByRole("link", { name: "Ajouter un article" }).click();
  await expect(heading(page, "Nouvel article")).toBeVisible();
  await field(page, "Nom").fill(name);
  await page.getByRole("radio", { name: "Hauts" }).check();
  await goOn(page);
  await goOn(page);
  await closeToasts(page);
  await primary(page).click();
  await expect(primary(page)).toBeDisabled();

  // The admin goes elsewhere, and the creation answers while they are away.
  await page
    .getByRole("link", { name: "Etoile Gym Espace comité" })
    .filter({ visible: true })
    .click();
  await expect(heading(page, "Accueil")).toBeVisible();
  release();
  await expect(shown(page, "Article créé.")).toBeVisible();
  await expect(page).toHaveURL("/portal");
  await expect(
    accounts.client.articleModel.findFirstOrThrow({ where: { name } }),
  ).resolves.toMatchObject({ name });

  // Back on the kept page, the fields are blank and the form is unlocked. The
  // page was hidden when it started again, so the fields must not rely on the
  // form ref (React detaches it while hidden).
  await closeToasts(page);
  await page.goBack();
  await expect(heading(page, "Nouvel article")).toBeVisible();
  await expect(primary(page)).toBeEnabled();
  await expect(field(page, "Nom")).toHaveValue("");
  await expect(
    page.getByRole("radio", { name: "Hauts" }).filter({ visible: true }),
  ).not.toBeChecked();
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await expect(main(page).getByText("Étape 1 sur 3")).toBeVisible();
  }

  await page.unroute((url) => url.pathname === "/portal/manage/catalogue/new");
});

test("an open quantity form keeps the total it showed when it opened", async ({
  page,
  accounts,
}) => {
  await signedInAdmin(page, accounts);
  await openCatalogue(page);

  // The phone goes through the three steps; the computer creates from the one
  // page, with no size yet.
  await newModel(page, "Costume du formulaire ouvert");
  await goOn(page);
  await goOn(page);
  await primary(page).click();
  await expect(shown(page, "Article créé.")).toBeVisible();
  await expect(heading(page, "Costume du formulaire ouvert")).toBeVisible();
  const modelId = new URL(page.url()).pathname.split("/").at(-1) ?? "";

  // The type is kept after a create: two sizes of one list are added without
  // choosing it again, and the cleared value is the only thing left to pick.
  await showTab(page, "Tailles");
  await field(page, "Type de taille").selectOption("LETTER");
  for (const [sizeValue, order] of [
    ["S", "0"],
    ["M", "1"],
  ]) {
    await field(page, "Taille").selectOption(sizeValue);
    await field(page, "Ordre").fill(order);
    await field(page, "Stock total").fill("5");
    await button(page, "Ajouter la taille").click();
    await expect(shown(page, "Taille ajoutée.")).toBeVisible();
  }

  // The form opens on a total of 5, and the admin asks for one more.
  const edited = await sizeCard(page, "S");
  await edited.getByRole("button", { name: "Modifier la taille" }).click();
  await edited.getByLabel("Stock total").fill("6");

  // Meanwhile the total becomes 7, and a save on another card refreshes the page.
  const variant = await accounts.client.variant.findFirstOrThrow({
    where: { articleModelId: modelId, sizeValue: "S" },
  });
  await accounts.client.variant.update({
    where: { id: variant.id },
    data: { totalQty: 7, availableQty: 7 },
  });
  await archiveSize(page, "M");

  // The difference the admin asked for still counts: 7 + 1, not 6.
  await (await sizeCard(page, "S"))
    .getByRole("button", { name: "Enregistrer" })
    .click();
  await expect(shown(page, "Taille enregistrée.")).toBeVisible();
  await expect(quantity(await sizeCard(page, "S"), "total")).toHaveText("8");
});

test("the admin catalogue filters by status and comes back to it", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const activeName = `Actif unique ${token}`;
  await accounts.client.articleModel.create({
    data: { name: activeName, categoryId: startingCategoryIds.TOP },
  });
  for (let index = 1; index <= 25; index += 1) {
    await accounts.client.articleModel.create({
      data: {
        name: `Pagination archivé ${String(index).padStart(2, "0")} ${token}`,
        categoryId: startingCategoryIds.BOTTOM,
        archivedAt: new Date(),
      },
    });
  }
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));

  await page.goto(`${cataloguePath}?q=${token}`);
  await expect(heading(page, "Articles")).toBeVisible();
  // Active models only: the archived ones are not in this list.
  await expect(
    main(page).getByRole("link", { name: activeName }),
  ).toBeVisible();
  await expect(
    main(page).getByRole("link", { name: `Pagination archivé 01 ${token}` }),
  ).toHaveCount(0);
  const status = () =>
    main(page).getByLabel("Statut").filter({ visible: true });
  await expect(status()).toHaveValue("");

  // The archived models share the same list and its page count.
  await status().selectOption("archived");
  const rows = () => main(page).getByRole("listitem").filter({ visible: true });
  await expect(rows()).toHaveCount(20);
  await rows().last().scrollIntoViewIfNeeded();
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(rows()).toHaveCount(25);

  await main(page)
    .getByRole("link", { name: `Pagination archivé 25 ${token}` })
    .click();
  await expect(heading(page, `Pagination archivé 25 ${token}`)).toBeVisible();
  // The detail's back link keeps the status and the loaded pages.
  await main(page).getByRole("link", { name: "Retour aux articles" }).click();
  await expect(heading(page, "Articles")).toBeVisible();
  await expect(status()).toHaveValue("archived");
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(rows()).toHaveCount(25);

  await status().selectOption("");
  await expect(
    main(page).getByRole("link", { name: activeName }),
  ).toBeVisible();
  await expect(rows()).toHaveCount(1);
});

test("a typed term goes when « Tout effacer » changes another filter", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  await accounts.client.articleModel.create({
    data: { name: `Haut ${token}`, categoryId: startingCategoryIds.TOP },
  });
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));

  await page.goto(`${cataloguePath}?category=${startingCategoryIds.TOP}`);
  const search = main(page)
    .getByPlaceholder("Nom de l’article")
    .filter({ visible: true });
  await expect(search).toHaveValue("");
  // Typed but never applied: the address's search stays empty, so only the
  // category changes when the link clears it (docs/lessons-learned.md, L52).
  await search.fill(`Jamais appliqué ${token}`);
  await main(page)
    .getByRole("link", { name: "Tout effacer" })
    .filter({ visible: true })
    .click();
  await expect(search).toHaveValue("");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("category"))
    .toBeNull();
});

test("a coach cannot open the catalogue", async ({ page, accounts }) => {
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);

  for (const path of [cataloguePath, `${cataloguePath}/new`]) {
    await page.goto(path);

    await expect(
      page.getByRole("heading", { level: 1, name: "Page introuvable" }),
    ).toBeVisible();
    await expect(
      main(page).getByRole("heading", { level: 1, name: "Articles" }),
    ).toHaveCount(0);
  }
});
