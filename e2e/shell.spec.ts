// The portal's shell: the phone's four tabs, the computer's top bar and Gestion
// side menu, the account menu and the font it serves (docs/DECISIONS.md, 055).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import {
  type Accounts,
  accountDialog,
  addArticleToBasket,
  closeToasts,
  expect,
  mainNav,
  mainNavLink,
  openAccountMenu,
  openManage,
  signIn,
  signOut,
  test,
  toast,
} from "./support/test.ts";

const phone = { width: 390, height: 844 };
const computer = { width: 1280, height: 900 };

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });

async function createModel(accounts: Accounts, name: string) {
  const model = await accounts.client.articleModel.create({
    data: { name, categoryId: startingCategoryIds.TOP },
  });
  await accounts.client.variant.create({
    data: {
      articleModelId: model.id,
      sizeType: "AGE",
      sizeValue: "7",
      sortOrder: 0,
      totalQty: 5,
      availableQty: 5,
    },
  });
  return model;
}

test("the phone's tabs mark the current screen and no tab is active under Gestion", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);
  await closeToasts(page);

  await expect(mainNav(page).getByRole("link")).toHaveText([
    "Accueil",
    "Catalogue",
    "Panier",
    "Réservations",
  ]);
  await expect(mainNavLink(page, "Accueil")).toHaveAttribute(
    "aria-current",
    "page",
  );

  await mainNavLink(page, "Catalogue").click();
  await expect(mainNavLink(page, "Catalogue")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.goto("/portal/basket");
  await expect(mainNavLink(page, "Panier")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.goto("/portal/reservations");
  await expect(mainNavLink(page, "Réservations")).toHaveAttribute(
    "aria-current",
    "page",
  );

  // A focused screen has no tab bar at all: its back button goes up instead.
  const model = await createModel(accounts, "Justaucorps fuschia");
  await page.goto(`/portal/catalogue/${model.id}`);
  await expect(heading(page, "Justaucorps fuschia")).toBeVisible();
  await expect(mainNav(page)).toBeHidden();

  // Gestion keeps the tab bar on its hub and lists, with no tab active.
  await signOut(page);
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await closeToasts(page);
  await openManage(page);
  await expect(mainNav(page).getByRole("link")).toHaveCount(4);
  expect(await mainNav(page).locator("[aria-current]").count()).toBe(0);
  await page.getByRole("link", { name: /^Comptes/ }).click();
  await expect(heading(page, "Comptes")).toBeVisible();
  await expect(mainNav(page)).toBeVisible();
  expect(await mainNav(page).locator("[aria-current]").count()).toBe(0);

  // A focused Gestion screen hides it too.
  await page.goto("/portal/manage/accounts/new");
  await expect(heading(page, "Ajouter un compte")).toBeVisible();
  await expect(mainNav(page)).toBeHidden();
  await page.goto("/portal/manage/colours/new");
  await expect(heading(page, "Ajouter une couleur")).toBeVisible();
  await expect(mainNav(page)).toBeHidden();
});

test("the tab bar's basket count follows the phone without a reload", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const token = crypto.randomUUID().slice(0, 8);
  const modelName = `Tutus du défilé ${token}`;
  const model = await createModel(accounts, modelName);
  await signIn(page, await accounts.newUser({ role: "COACH" }));

  await page.goto(`/portal/catalogue/${model.id}`);
  await addArticleToBasket(page, "7 ans");
  await page.getByRole("link", { name: "Voir le panier" }).click();
  await expect(heading(page, "Panier")).toBeVisible();
  await expect(mainNavLink(page, /^Panier, 1 ligne$/)).toBeVisible();

  // Removing the line writes the phone's basket, and the tab bar follows
  // without a navigation.
  await page.getByRole("button", { name: /^Retirer / }).click();
  await expect(mainNavLink(page, "Panier")).toBeVisible();
  await expect(mainNav(page).locator("[data-basket-count]")).toHaveCount(0);
});

test("the computer's top bar carries the coach links and the basket's count", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(computer);
  const token = crypto.randomUUID().slice(0, 8);
  const modelName = `Chemises du gala ${token}`;
  const model = await createModel(accounts, modelName);
  await signIn(page, await accounts.newUser({ role: "COACH" }));

  await expect(mainNav(page).getByRole("link")).toHaveText([
    "Accueil",
    "Catalogue",
    "Mes réservations",
  ]);
  await expect(
    page.getByRole("link", { name: "Panier", exact: true }),
  ).toHaveAttribute("data-basket-count", "0");

  await page.goto(`/portal/catalogue/${model.id}`);
  await addArticleToBasket(page, "7 ans");
  await page.getByRole("link", { name: "Voir le panier" }).click();
  await expect(heading(page, "Panier")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Panier, 1 ligne", exact: true }),
  ).toHaveAttribute("data-basket-count", "1");
});

test("the phone header keeps the account avatar at the right edge on every coach screen", async ({
  page,
  accounts,
}) => {
  const coach = await accounts.newUser({ role: "COACH" });
  // A long name must not push the avatar away from the right edge.
  coach.name = "Camille Exemple Des Ursulines De Calais";
  await accounts.client.user.update({
    where: { id: coach.id },
    data: { name: coach.name },
  });
  await signIn(page, coach);
  await closeToasts(page);

  for (const width of [390, 360, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const { path, title } of [
      { path: "/portal", title: "Accueil" },
      { path: "/portal/catalogue", title: "Catalogue" },
      { path: "/portal/basket", title: "Panier" },
      { path: "/portal/reservations", title: "Mes réservations" },
    ]) {
      await page.goto(path);
      await expect(heading(page, title)).toBeVisible();
      const header = page.locator("header").filter({ visible: true });
      const logo = header.getByRole("link", { name: /Etoile Gym/ });
      const avatar = header.getByRole("button", { name: "Mon compte" });
      await expect(logo).toBeVisible();
      await expect(avatar).toBeVisible();

      const logoBox = await logo.boundingBox();
      const avatarBox = await avatar.boundingBox();
      expect(logoBox?.x).toBeLessThanOrEqual(24);
      const avatarRight = (avatarBox?.x ?? 0) + (avatarBox?.width ?? 0);
      // The avatar touches the page content's right padding, not the logo.
      const paddingRight = await page
        .getByRole("main")
        .evaluate((main) => parseFloat(getComputedStyle(main).paddingRight));
      expect(avatarRight).toBeGreaterThan(width - paddingRight - 2);
      expect(avatarRight).toBeLessThanOrEqual(width - paddingRight + 2);
      expect((avatarBox?.x ?? 0) - (logoBox?.x ?? 0)).toBeGreaterThan(
        width / 2,
      );
      expect(Math.round(avatarBox?.width ?? 0)).toBe(44);
      expect(Math.round(avatarBox?.height ?? 0)).toBe(44);

      // Nothing overflows sideways, even at 360 px with a long name.
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }
  }
});

test("the computer header still holds the logo, the links, the basket and the avatar in order", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);
  await closeToasts(page);

  const header = page.locator("header").filter({ visible: true });
  const logo = header.getByRole("link", { name: /Etoile Gym/ });
  const nav = mainNav(page);
  await expect(nav.getByRole("link")).toHaveText([
    "Accueil",
    "Catalogue",
    "Mes réservations",
  ]);
  const basket = header.getByRole("link", { name: /^Panier/ });
  const avatar = header.getByRole("button", { name: "Mon compte" });
  for (const control of [logo, nav, basket, avatar]) {
    await expect(control).toBeVisible();
  }

  const boxes = await Promise.all(
    [logo, nav, basket, avatar].map((control) => control.boundingBox()),
  );
  for (let index = 1; index < boxes.length; index += 1) {
    const previous = boxes[index - 1];
    const next = boxes[index];
    expect((previous?.x ?? 0) + (previous?.width ?? 0)).toBeLessThanOrEqual(
      next?.x ?? 0,
    );
  }
  // The avatar sits at the right edge of the header's content box.
  const row = header.locator("div").first();
  const rowBox = await row.boundingBox();
  const paddingRight = await row.evaluate((element) =>
    parseFloat(getComputedStyle(element).paddingRight),
  );
  const avatarBox = boxes[3];
  expect(
    Math.abs(
      (avatarBox?.x ?? 0) +
        (avatarBox?.width ?? 0) -
        ((rowBox?.x ?? 0) + (rowBox?.width ?? 0) - paddingRight),
    ),
  ).toBeLessThan(2);
});

test("the Gestion phone header keeps the logo at the left and the avatar at the right", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openManage(page);

  const header = page.locator("header").filter({ visible: true });
  const logo = header.getByRole("link", { name: /Etoile Gym/ });
  const avatar = header.getByRole("button", { name: "Mon compte" });
  await expect(logo).toBeVisible();
  await expect(avatar).toBeVisible();
  const logoBox = await logo.boundingBox();
  const avatarBox = await avatar.boundingBox();
  expect(logoBox?.x ?? 999).toBeLessThan(24);
  const avatarRight = (avatarBox?.x ?? 0) + (avatarBox?.width ?? 0);
  expect(avatarRight).toBeGreaterThan(phone.width - 24);
  expect(avatarRight).toBeLessThanOrEqual(phone.width);
  expect((avatarBox?.x ?? 0) - (logoBox?.x ?? 0)).toBeGreaterThan(
    phone.width / 2,
  );
});

test("the account menu is a bottom sheet on a phone, traps focus, closes and returns it", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const coach = await accounts.newUser({ role: "COACH" });
  const team = await accounts.newTeam({
    name: `Benjamins ${crypto.randomUUID().slice(0, 8)}`,
    coachIds: [coach.id],
  });
  await signIn(page, coach);
  await closeToasts(page);

  await openAccountMenu(page);
  const dialog = accountDialog(page);
  // Wait for the open animation to settle before reading where it sits.
  await expect
    .poll(async () => (await dialog.boundingBox())?.x ?? 999)
    .toBeLessThan(2);
  const box = await dialog.boundingBox();
  // A bottom sheet: it reaches the bottom of the phone, edge to edge.
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(800);
  expect(box?.x ?? 1).toBeLessThan(2);

  // The account's own information, and the note about who changes it.
  await expect(dialog.getByText(coach.name)).toBeVisible();
  await expect(dialog.getByText(coach.email)).toBeVisible();
  await expect(dialog.getByText("Coach", { exact: true })).toBeVisible();
  await expect(dialog.getByText(team.name)).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Mes réservations" }),
  ).toBeVisible();
  await expect(
    dialog.getByText(/demandez à un gestionnaire du club/),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "Gestion du club" }),
  ).toHaveCount(0);

  // Focus never reaches a control of the page behind the sheet, however many
  // times Tab is pressed. Base UI moves it through its own focus guards, which
  // are not page controls.
  await dialog.getByRole("link", { name: "Mes réservations" }).focus();
  for (let press = 0; press < 12; press += 1) {
    await page.keyboard.press("Tab");
    // Base UI sends the focus back from its guard on the next animation frame:
    // wait for that instead of reading the frame it is leaving.
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.activeElement?.closest("header, main") === null,
          ),
        { timeout: 2_000 },
      )
      .toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Mon compte" })).toBeFocused();

  // The close button does the same and returns the focus to the avatar.
  await openAccountMenu(page);
  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Mon compte" })).toBeFocused();
});

test("the admin's account menu is a drop-down that leads to Gestion", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(computer);
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);

  await openAccountMenu(page);
  const dialog = accountDialog(page);
  const box = await dialog.boundingBox();
  expect(box?.y ?? 999).toBeLessThan(200);
  expect(box?.x ?? 0).toBeGreaterThan(800);
  await expect(dialog.getByRole("link")).toHaveText([
    "Gestion du club",
    "Mes réservations",
    "Guide d’utilisation",
  ]);

  await dialog.getByRole("link", { name: "Gestion du club" }).click();
  await expect(page).toHaveURL("/portal/manage");
  await expect(heading(page, "Gestion")).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Gestion" }).getByRole("link"),
  ).toHaveText([
    "Tableau de bord",
    "Réservations",
    "Période de réservation",
    "Manquants ou abîmés",
    "Articles",
    "Catégories",
    "Couleurs",
    "Comptes",
    "Équipes",
  ]);
});

test("the Gestion side menu marks only the page shown and keeps its account menu beside the avatar", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(computer);
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openManage(page);

  const sidebar = page.getByRole("navigation", { name: "Gestion" });
  // The hub is the root of the trail: it does not stay current under a page.
  await expect(
    sidebar.getByRole("link", { name: "Tableau de bord" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(sidebar.locator("[aria-current]")).toHaveCount(1);

  await sidebar.getByRole("link", { name: "Comptes" }).click();
  await expect(page).toHaveURL("/portal/manage/accounts");
  await expect(heading(page, "Comptes")).toBeVisible();
  // One current entry only, or a screen reader announces two.
  await expect(sidebar.locator("[aria-current]")).toHaveCount(1);
  await expect(sidebar.getByRole("link", { name: "Comptes" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    sidebar.getByRole("link", { name: "Tableau de bord" }),
  ).not.toHaveAttribute("aria-current", "page");

  // The sidebar card's avatar is the compact one, and its menu opens beside it
  // rather than at the top-right of the screen.
  const trigger = page
    .getByRole("button", { name: "Mon compte" })
    .filter({ visible: true });
  const triggerBox = await trigger.boundingBox();
  expect(Math.round(triggerBox?.width ?? 0)).toBe(36);
  expect(Math.round(triggerBox?.height ?? 0)).toBe(36);

  await openAccountMenu(page);
  const dialog = accountDialog(page);
  await expect
    .poll(async () => (await dialog.boundingBox())?.x ?? 0)
    .toBeGreaterThan(200);
  const box = await dialog.boundingBox();
  expect(box?.x ?? 0).toBeLessThan(400);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeGreaterThan(700);
});

test("the Gestion trail belongs to the admin's chrome", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(computer);
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await page.goto("/portal/manage/accounts");
  const trail = page.getByRole("navigation", { name: "Fil d’Ariane" });
  await expect(trail).toBeVisible();
  await expect(trail.getByRole("link", { name: "Gestion" })).toBeVisible();
  await expect(trail.getByText("Comptes", { exact: true })).toBeVisible();

  // A detail page names itself last and keeps its list a link: only the last
  // crumb is the current page (docs/DECISIONS.md, 061).
  const token = randomUUID().slice(0, 8);
  const name = `Justaucorps ${token}`;
  const model = await createModel(accounts, name);
  await page.goto(`/portal/manage/catalogue/${model.id}`);
  await expect(trail.getByRole("link")).toHaveText(["Gestion", "Articles"]);
  await expect(trail.locator("[aria-current='page']")).toHaveText(name);

  // Every Gestion detail page registers its own name, not only the article one.
  const accountName = `Compte ${token}`;
  const account = await accounts.client.user.create({
    data: { name: accountName, email: `trail-${token}@example.com` },
  });
  await page.goto(`/portal/manage/accounts/${account.id}`);
  await expect(trail.getByRole("link")).toHaveText(["Gestion", "Comptes"]);
  await expect(trail.locator("[aria-current='page']")).toHaveText(accountName);

  const teamName = `Équipe ${token}`;
  const team = await accounts.newTeam({ name: teamName });
  await page.goto(`/portal/manage/teams/${team.id}`);
  await expect(trail.getByRole("link")).toHaveText(["Gestion", "Équipes"]);
  await expect(trail.locator("[aria-current='page']")).toHaveText(teamName);

  const categoryName = `Catégorie ${token}`;
  const category = await accounts.client.articleCategory.create({
    data: { name: categoryName, symbol: "🎩", sortOrder: 50 },
  });
  await page.goto(`/portal/manage/categories/${category.id}`);
  await expect(trail.getByRole("link")).toHaveText(["Gestion", "Catégories"]);
  await expect(trail.locator("[aria-current='page']")).toHaveText(categoryName);

  const booker = await accounts.newUser({ role: "COACH" });
  const reservationName = `Réservation ${token}`;
  const reservation = await accounts.client.reservation.create({
    data: {
      coachId: booker.id,
      teamId: team.id,
      teamName: reservationName,
      submissionId: randomUUID(),
      confirmationResult: { lines: [] },
    },
  });
  await page.goto(`/portal/manage/reservations/${reservation.id}`);
  await expect(trail.getByRole("link")).toHaveText(["Gestion", "Réservations"]);
  await expect(trail.locator("[aria-current='page']")).toHaveText(
    reservationName,
  );

  // Leaving the detail page drops its crumb: the list is current again, even
  // while Next.js keeps the page left behind in the document.
  await page.getByRole("link", { name: "Retour aux réservations" }).click();
  await expect(trail.getByRole("link")).toHaveText(["Gestion"]);
  await expect(trail.locator("[aria-current='page']")).toHaveText(
    "Réservations",
  );

  await signOut(page);
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);
  await page.goto("/portal/manage/accounts");
  await expect(heading(page, "Page introuvable")).toBeVisible();
  // The menu must not reveal what the page refuses.
  await expect(
    page.getByRole("navigation", { name: "Fil d’Ariane" }),
  ).toHaveCount(0);
});

test("Inter is served by the app, with no request to a font host", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (request) => {
    const host = new URL(request.url()).host;
    if (host.endsWith("googleapis.com") || host.endsWith("gstatic.com")) {
      external.push(request.url());
    }
  });

  await page.goto("/sign-in");
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect(
    page.getByRole("heading", { level: 1, name: "Connexion" }),
  ).toBeVisible();
  expect(external).toEqual([]);
  expect(
    await page.evaluate(() => getComputedStyle(document.body).fontFamily),
  ).toContain("Inter");
});

const parisYear = () =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris",
    year: "numeric",
  }).format(new Date());

function footerLink(page: Page) {
  return page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Fritz", exact: true });
}

async function expectFooterAboveBar(
  page: Page,
  bar: ReturnType<Page["locator"]>,
) {
  // Retry the scroll while the streamed page settles: a list that grows after
  // the first scroll leaves the footer below the fold again.
  await expect
    .poll(async () => {
      await page.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight),
      );
      const linkBox = await footerLink(page).boundingBox();
      const barBox = await bar.boundingBox();
      if (!linkBox || !barBox) {
        return false;
      }
      const bottom = linkBox.y + linkBox.height;
      const viewportHeight = page.viewportSize()?.height ?? 0;
      return (
        linkBox.y >= 0 &&
        bottom <= barBox.y + 0.5 &&
        bottom <= viewportHeight + 0.5
      );
    })
    .toBe(true);
}

test("the footer follows every coach screen and stays above the phone's fixed bars", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const token = randomUUID().slice(0, 8);
  const modelName = `Justaucorps ${token}`;
  const model = await createModel(accounts, modelName);
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);

  const footer = page.getByRole("contentinfo");
  const link = footer.getByRole("link", { name: "Fritz", exact: true });
  const year = parisYear();

  for (const { path, title } of [
    { path: "/portal", title: "Accueil" },
    // Filter the catalogue to this test's own model: other tests leave enough
    // models for an extra page, and the list loads it as soon as the footer
    // scrolls into view, moving the footer away again.
    { path: `/portal/catalogue?q=${token}`, title: "Catalogue" },
    { path: "/portal/basket", title: "Panier" },
    { path: "/portal/reservations", title: "Mes réservations" },
  ]) {
    await page.goto(path);
    await expect(heading(page, title)).toBeVisible();
    await expect(footer).toBeVisible();
    await expect(footer).toContainText(`© ${year} Etoile Gym · Fait avec`);
    await expect(footer).toContainText("Fait avec amour par");
    await expect(link).toHaveAttribute("href", "https://github.com/FritzDev/");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expectFooterAboveBar(page, mainNav(page));
  }

  // An empty basket has no fixed form: it keeps the normal phone clearance.
  await page.goto("/portal/basket");
  await expect(heading(page, "Panier")).toBeVisible();
  const emptyClearance = await page.evaluate(() => {
    const frame = document.querySelector(".portal-frame");
    return frame ? Number.parseFloat(getComputedStyle(frame).paddingBottom) : 0;
  });
  expect(emptyClearance).toBeLessThan(200);

  const linkBox = await link.boundingBox();
  expect(linkBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  // A focused screen has no tab bar; its fixed action bar still leaves the
  // footer clear when scrolled to the end.
  await page.goto(`/portal/catalogue/${model.id}`);
  await expect(heading(page, modelName)).toBeVisible();
  const actionBar = page
    .locator("div.fixed")
    .filter({ has: page.getByRole("button", { name: "Ajouter au panier" }) })
    .filter({ visible: true });
  await expect(actionBar).toBeVisible();
  await expect(footer).toBeVisible();
  await expectFooterAboveBar(page, actionBar);
});

test("the footer stays above the basket's fixed form and the return screen's fixed bar on a phone", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const token = randomUUID().slice(0, 8);
  const modelName = `Justaucorps ${token}`;
  const teamName = `Poussines — ${token}`;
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
  const model = await createModel(accounts, modelName);
  const variant = await accounts.client.variant.findFirstOrThrow({
    where: { articleModelId: model.id },
  });
  const coach = await accounts.newUser({ role: "COACH" });
  const team = await accounts.newTeam({ name: teamName, coachIds: [coach.id] });
  const admin = await accounts.newUser({ role: "ADMIN" });
  const footer = page.getByRole("contentinfo");

  await signIn(page, coach);
  await page.goto(`/portal/catalogue/${model.id}`);
  await expect(heading(page, modelName)).toBeVisible();
  await addArticleToBasket(page, "7 ans", 1);
  await expect(
    toast(page, "Ajouté au panier : 7 ans × 1.").last(),
  ).toBeVisible();
  await page.goto("/portal/basket");
  await expect(heading(page, "Panier")).toBeVisible();
  const teamRadio = page
    .getByRole("main")
    .getByRole("radio", { name: teamName, exact: true });
  await teamRadio.locator("xpath=ancestor::label[1]").click();
  await expect(teamRadio).toBeChecked();
  const basketForm = page.locator("form.fixed").filter({ visible: true });
  await expect(basketForm).toBeVisible();
  await expect(footer).toBeVisible();
  await expectFooterAboveBar(page, basketForm);

  // Narrowest screen and a failed confirmation: the notice wraps and the form
  // gains its error block, and the footer follows the taller fixed form.
  await page.setViewportSize({ width: 320, height: 740 });
  await page.route("**/portal/basket", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page.getByRole("button", { name: "Confirmer la réservation" }).click();
  await expect(basketForm.getByRole("alert")).toBeVisible();
  await closeToasts(page);
  await expectFooterAboveBar(page, basketForm);
  await page.unroute("**/portal/basket");
  await page.setViewportSize(phone);

  const reservation = await accounts.client.reservation.create({
    data: {
      coachId: coach.id,
      teamId: team.id,
      teamName,
      status: "CHECKED_OUT",
      submissionId: randomUUID(),
      confirmationResult: {},
      checkedOutAt: new Date(),
      checkedOutById: admin.id,
      lines: { create: [{ variantId: variant.id, quantity: 2 }] },
    },
  });
  await signOut(page);
  await signIn(page, admin);
  await page.goto(`/portal/manage/reservations/${reservation.id}`);
  await expect(heading(page, teamName)).toBeVisible();
  const returnBar = page
    .locator("div.fixed")
    .filter({
      has: page.getByRole("button", { name: "Enregistrer le retour" }),
    })
    .filter({ visible: true });
  await expect(returnBar).toBeVisible();
  await expect(footer).toBeVisible();
  await expectFooterAboveBar(page, returnBar);
});

test("the footer sits on the Gestion screens and clears the phone's tab bar", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  await openManage(page);

  const footer = page.getByRole("contentinfo");
  await expect(footer).toBeVisible();
  await expect(footer).toContainText(`© ${parisYear()} Etoile Gym · Fait avec`);
  await expectFooterAboveBar(page, mainNav(page));

  // Filter the accounts to this test's own: other tests leave enough of them for
  // extra pages, which the list loads as the footer scrolls into view. Eight rows
  // are under one page, and still make the phone's screen scroll.
  const token = randomUUID().slice(0, 8);
  for (let index = 0; index < 8; index += 1) {
    const coach = await accounts.newUser({ activated: false });
    await accounts.client.user.update({
      where: { id: coach.id },
      data: { name: `Camille Exemple ${token}` },
    });
  }
  await page.goto(`/portal/manage/accounts?q=${token}`);
  await expect(heading(page, "Comptes")).toBeVisible();
  // Wait for the streamed list so the document height is final before
  // scrolling to its end.
  await expect(
    page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ hasText: token, visible: true }),
  ).toHaveCount(8);
  await expect(footer).toBeVisible();
  await expectFooterAboveBar(page, mainNav(page));
});

test("on a computer a short page keeps the footer at the bottom, clear of the Gestion side menu, and the link is reachable with a focus ring", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(computer);
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);

  await page.goto("/portal/reservations");
  await expect(heading(page, "Mes réservations")).toBeVisible();
  const footer = page.getByRole("contentinfo");
  const footerBox = await footer.boundingBox();
  expect((footerBox?.y ?? 0) + (footerBox?.height ?? 0)).toBeGreaterThanOrEqual(
    computer.height - 2,
  );
  await expect(footer).toContainText(`© ${parisYear()} Etoile Gym · Fait avec`);

  const link = footerLink(page);
  await link.focus();
  await expect(link).toBeFocused();
  const ring = await link.evaluate(
    (element) => getComputedStyle(element).boxShadow,
  );
  expect(ring).not.toBe("none");
  const linkBox = await link.boundingBox();
  expect(linkBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  // The Gestion side menu keeps its own column and the footer begins to its
  // right, never under it.
  await openManage(page);
  const sidebar = page.locator("aside").filter({ visible: true });
  const manageFooter = page.getByRole("contentinfo");
  await expect(manageFooter).toBeVisible();
  const sidebarBox = await sidebar.boundingBox();
  const manageFooterBox = await manageFooter.boundingBox();
  expect(sidebarBox).not.toBeNull();
  expect(manageFooterBox).not.toBeNull();
  expect((sidebarBox?.x ?? 0) + (sidebarBox?.width ?? 0)).toBeLessThanOrEqual(
    manageFooterBox?.x ?? 0,
  );

  // On a wide screen the credit stays centred under the main content column.
  await page.setViewportSize({ width: 1600, height: 900 });
  const columns = await page.evaluate(() => {
    const contentBox = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) {
        return null;
      }
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left + Number.parseFloat(style.paddingLeft),
        right: rect.right - Number.parseFloat(style.paddingRight),
      };
    };
    return {
      main: contentBox(".portal-main"),
      footer: contentBox(".portal-footer"),
    };
  });
  expect(columns.main).not.toBeNull();
  expect(columns.footer).not.toBeNull();
  expect(
    Math.abs((columns.footer?.left ?? 0) - (columns.main?.left ?? 0)),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs((columns.footer?.right ?? 0) - (columns.main?.right ?? 0)),
  ).toBeLessThanOrEqual(1);
});
