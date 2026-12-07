// Managing the catalogue from an admin's phone: models, sizes, quantities,
// archiving, and the label of an archived size.
import { randomBytes, randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";
import {
  type Accounts,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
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

// An invented costume photo: a plain gradient, never a person.
async function costumeJpeg(colour: { r: number; g: number; b: number }) {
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
  await main(page)
    .getByRole("link", { name: /Catalogue/ })
    .click();
  await expect(heading(page, "Catalogue")).toBeVisible();
}

test("an admin keeps the catalogue, its stock and its archived sizes", async ({
  page,
  accounts,
}) => {
  // This one flow creates, edits and archives a model, uploads and replaces a
  // large photo, and restores the model: it runs at ~19 s on CI and has no room
  // left in the default 30 s on a loaded runner (docs/lessons-learned.md, L38).
  test.slow();
  await signedInAdmin(page, accounts);
  await openCatalogue(page);

  // A blank name is refused before anything is saved.
  await main(page).getByRole("link", { name: "Ajouter un costume" }).click();
  await expect(heading(page, "Ajouter un costume")).toBeVisible();
  await button(page, "Créer le costume").click();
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
  await button(page, "Créer le costume").click();

  await expect(shown(page, "Costume créé.")).toBeVisible();
  await expect(heading(page, "Tutus d’essai")).toBeVisible();
  await expect(
    main(page).getByText("Couleurs : Rouge, Bleu marine", { exact: true }),
  ).toBeVisible();
  const modelId = new URL(page.url()).pathname.split("/").at(-1) ?? "";
  expect(modelId).toMatch(/^[0-9a-f-]{36}$/);
  await expectNoSidewaysScroll(page);

  // The model itself can be edited, its colours included.
  await field(page, "Nom").fill("Tutus d’essai modifiés");
  await page.getByRole("radio", { name: "Robes & combis" }).check();
  await page
    .getByRole("checkbox", { name: "Bleu marine", exact: true })
    .uncheck();
  await page.getByRole("checkbox", { name: "Vert", exact: true }).check();
  await button(page, "Enregistrer").click();
  await expect(shown(page, "Costume enregistré.")).toBeVisible();
  await expect(heading(page, "Tutus d’essai modifiés")).toBeVisible();
  await expect(
    main(page).getByText("Robes & combis").filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    main(page).getByText("Couleurs : Rouge, Vert", { exact: true }),
  ).toBeVisible();

  // A size is chosen from the list, never typed: none is refused.
  await button(page, "Ajouter la taille").click();
  await expect(shown(page, "Choisissez une taille.")).toBeVisible();

  // The variant starts with all of its size available.
  await field(page, "Type de taille").selectOption("AGE");
  await field(page, "Taille").selectOption("7");
  await field(page, "Ordre").fill("0");
  await field(page, "Stock total").fill("5");
  await button(page, "Ajouter la taille").click();

  await expect(shown(page, "Taille ajoutée.")).toBeVisible();
  const card = variantCard(page, "7 ans");
  await expect(card).toBeVisible();
  await expect(quantity(card, "total")).toHaveText("5");
  await expect(quantity(card, "available")).toHaveText("5");
  await expect(quantity(card, "out")).toHaveText("0");

  // The colours belong to the costume: the size card has no colour choice.
  await expect(
    page.getByRole("checkbox", { name: "Vert", exact: true }),
  ).toBeChecked();
  await expect(card.getByRole("checkbox")).toHaveCount(0);

  // A quantity edit changes both quantities by the difference.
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
  await expect(quantity(card, "total")).toHaveText("3");
  await expect(quantity(card, "available")).toHaveText("3");

  // A reservation lands while the form is open: saving keeps it.
  await card.getByRole("button", { name: "Modifier la taille" }).click();
  const variant = await accounts.client.variant.findFirstOrThrow({
    where: { costumeModelId: modelId, sizeValue: "7" },
  });
  await accounts.client.variant.update({
    where: { id: variant.id },
    data: { availableQty: 1 },
  });
  await card.getByLabel("Stock total").fill("5");
  await closeToasts(page);
  await card.getByRole("button", { name: "Enregistrer" }).click();
  await expect(shown(page, "Taille enregistrée.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(quantity(card, "total")).toHaveText("5");
  await expect(quantity(card, "available")).toHaveText("3");
  await expect(quantity(card, "out")).toHaveText("2");

  // The total cannot drop under what is reserved, and the message says why.
  await card.getByRole("button", { name: "Modifier la taille" }).click();
  await card.getByLabel("Stock total").fill("1");
  // The earlier saves left a stack of toasts over the form on a phone; clear
  // it so the refusal's own toast is the one on screen
  // (docs/lessons-learned.md, L29).
  await closeToasts(page);
  await card.getByRole("button", { name: "Enregistrer" }).click();
  await expect(
    toast(
      page,
      "Impossible : 2 pièces en réservation. Le stock total ne peut pas descendre sous 2.",
    ),
  ).toBeVisible();
  await expect(quantity(card, "total")).toHaveText("5");
  await card.getByRole("button", { name: "Annuler" }).click();

  // A size is archived, not deleted, and comes back with its stock. The list
  // shows the active sizes by default: the archived one leaves it, and is read
  // only when the status filter asks for it.
  await card.getByRole("button", { name: "Archiver la taille" }).click();
  await expect(shown(page, "Taille archivée.")).toBeVisible();
  await expect(variantCard(page, "7 ans")).toHaveCount(0);
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("archived");
  const archived = variantCard(page, "7 ans");
  await expect(archived).toContainText("Archivée");
  await expect(quantity(archived, "total")).toHaveText("5");
  await archived.getByRole("button", { name: "Restaurer la taille" }).click();
  await expect(shown(page, "Taille restaurée.")).toBeVisible();
  await expect(variantCard(page, "7 ans")).toHaveCount(0);
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("");
  await expect(variantCard(page, "7 ans")).toBeVisible();

  // Its size cannot make a second variant while it is archived. The message
  // offers to restore it instead.
  await variantCard(page, "7 ans")
    .getByRole("button", { name: "Archiver la taille" })
    .click();
  await expect(shown(page, "Taille archivée.")).toBeVisible();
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
    shown(page, "Cette taille existe déjà pour ce costume."),
  ).toBeVisible();

  // A photo can be added, replaced and removed from a phone. The screen says
  // that no photo may show a person.
  await expect(
    main(page).getByText(
      "Aucune photo ne doit montrer une personne. Cadrez le costume seul.",
    ),
  ).toBeVisible();
  const photoInput = main(page).locator('input[type="file"]');
  const largePhoto = await largePhonePhoto();
  // The host refuses a request above about 4.5 MB; the browser shrinks this one.
  expect(largePhoto.byteLength).toBeGreaterThan(4 * 1024 * 1024);
  await photoInput.setInputFiles({
    name: "costume.jpg",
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
    await accounts.client.costumeModel.findUniqueOrThrow({
      where: { id: modelId },
    })
  ).photoKey;
  expect(firstPhotoKey).not.toBeNull();
  await closeToasts(page);

  await photoInput.setInputFiles({
    name: "costume-remplace.jpg",
    mimeType: "image/jpeg",
    buffer: await costumeJpeg({ r: 200, g: 120, b: 30 }),
  });
  await button(page, "Enregistrer la photo").click();
  await expect(shown(page, "Photo enregistrée.")).toBeVisible();
  await expect
    .poll(() => preview.locator('img[data-photo="full"]').getAttribute("src"))
    .not.toBe(firstSrc);
  const secondPhotoKey = (
    await accounts.client.costumeModel.findUniqueOrThrow({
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
      await accounts.client.costumeModel.findUniqueOrThrow({
        where: { id: modelId },
      })
    ).photoKey,
  ).toBeNull();
  await closeToasts(page);

  // Archiving a model leaves its sizes alone, and the model can be restored.
  await button(page, "Archiver le costume").click();
  await expect(shown(page, "Costume archivé.")).toBeVisible();
  await expect(
    main(page)
      .getByText(/· Archivé/)
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(variantCard(page, "7 ans")).toBeVisible();
  await expect(button(page, "Ajouter la taille")).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await main(page).getByRole("link", { name: "Catalogue" }).click();
  await expect(heading(page, "Catalogue")).toBeVisible();
  // The list shows the active models by default: ask for the archived ones.
  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("archived");
  await main(page)
    .getByPlaceholder("Nom du costume")
    .filter({ visible: true })
    .fill("Tutus d’essai modifiés");
  await main(page)
    .getByRole("button", { name: "Rechercher" })
    .filter({ visible: true })
    .click();
  const archivedRow = main(page).locator(
    `a[href^="/portal/manage/catalogue/${modelId}"]`,
  );
  await expect(archivedRow).toContainText("Archivé");

  // Archived rows leave the active list, and are restorable from their menu
  // without losing the filter.
  await main(page)
    .getByRole("button", {
      name: "Actions pour le costume Tutus d’essai modifiés",
    })
    .click();
  await page.getByRole("menuitem", { name: "Restaurer" }).click();
  await expect(shown(page, "Costume restauré.")).toBeVisible();
  await expect(archivedRow).toHaveCount(0);
  await expect(
    main(page).getByLabel("Statut").filter({ visible: true }),
  ).toHaveValue("archived");

  await main(page)
    .getByLabel("Statut")
    .filter({ visible: true })
    .selectOption("");
  await expect(
    main(page).locator(`a[href^="/portal/manage/catalogue/${modelId}"]`),
  ).toBeVisible();
});

test("an open quantity form keeps the total it showed when it opened", async ({
  page,
  accounts,
}) => {
  await signedInAdmin(page, accounts);
  await openCatalogue(page);

  await main(page).getByRole("link", { name: "Ajouter un costume" }).click();
  await field(page, "Nom").fill("Costume du formulaire ouvert");
  await page.getByRole("radio", { name: "Hauts" }).check();
  await button(page, "Créer le costume").click();
  await expect(heading(page, "Costume du formulaire ouvert")).toBeVisible();
  const modelId = new URL(page.url()).pathname.split("/").at(-1) ?? "";

  // The type is kept after a create: two sizes of one list are added without
  // choosing it again, and the cleared value is the only thing left to pick.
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
  const edited = variantCard(page, "S");
  await edited.getByRole("button", { name: "Modifier la taille" }).click();
  await edited.getByLabel("Stock total").fill("6");

  // Meanwhile the total becomes 7, and a save on another card refreshes the page.
  const variant = await accounts.client.variant.findFirstOrThrow({
    where: { costumeModelId: modelId, sizeValue: "S" },
  });
  await accounts.client.variant.update({
    where: { id: variant.id },
    data: { totalQty: 7, availableQty: 7 },
  });
  await variantCard(page, "M")
    .getByRole("button", { name: "Archiver la taille" })
    .click();
  await expect(shown(page, "Taille archivée.")).toBeVisible();

  // The difference the admin asked for still counts: 7 + 1, not 6.
  await edited.getByRole("button", { name: "Enregistrer" }).click();
  await expect(shown(page, "Taille enregistrée.")).toBeVisible();
  await expect(quantity(variantCard(page, "S"), "total")).toHaveText("8");
});

test("the admin catalogue filters by status and comes back to it", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const activeName = `Actif unique ${token}`;
  await accounts.client.costumeModel.create({
    data: { name: activeName, category: "TOP" },
  });
  for (let index = 1; index <= 25; index += 1) {
    await accounts.client.costumeModel.create({
      data: {
        name: `Pagination archivé ${String(index).padStart(2, "0")} ${token}`,
        category: "BOTTOM",
        archivedAt: new Date(),
      },
    });
  }
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));

  await page.goto(`${cataloguePath}?q=${token}`);
  await expect(heading(page, "Catalogue")).toBeVisible();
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
  await main(page).getByRole("link", { name: "Catalogue" }).click();
  await expect(heading(page, "Catalogue")).toBeVisible();
  await expect(status()).toHaveValue("archived");
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).toBe("2");
  await expect(rows()).toHaveCount(25);

  await status().selectOption("");
  await expect(
    main(page).getByRole("link", { name: activeName }),
  ).toBeVisible();
  await expect(rows()).toHaveCount(1);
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
      main(page).getByRole("heading", { level: 1, name: "Catalogue" }),
    ).toHaveCount(0);
  }
});
