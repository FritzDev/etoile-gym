import { randomInt, randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import type { PrismaClient } from "../../src/generated/prisma/client.ts";
import {
  issueActivationLink,
  setPasswordFromLink,
} from "../../src/lib/auth/activation-link.ts";
import { newPasswordSchemaFor } from "../../src/lib/auth/auth-schemas.ts";
import { parseE2eEnv } from "../../src/lib/core/env.ts";
import { e2eAppUrl } from "./app-url.ts";
import { createClient } from "./database.ts";

export { expect };

export const appUrl = e2eAppUrl();

type Account = {
  role?: "ADMIN" | "COACH";
  // false: invited, with no password yet.
  activated?: boolean;
};

export type TestUser = {
  id: string;
  name: string;
  email: string;
  // Invented for this run, and only valid in the throwaway E2E database.
  password: string;
};

function createAccounts(client: PrismaClient) {
  async function newLink(userId: string, now?: Date) {
    const { url } = await client.$transaction((tx) =>
      issueActivationLink(tx, { userId, appUrl, now }),
    );
    return url;
  }

  async function newUser({ role = "COACH", activated = true }: Account = {}) {
    const unique = randomUUID();
    const name = role === "ADMIN" ? "Admin Exemple" : "Camille Exemple";
    const email = `${role.toLowerCase()}-${unique}@example.com`;
    // A random UUID can still hold a repeated or sequential run, so keep
    // drawing one until the activation rules accept it.
    const schema = newPasswordSchemaFor({ name, email });
    let password = "";
    do {
      password = `test-${randomUUID()}`;
    } while (!schema.safeParse(password).success);
    const user: TestUser = {
      id: "",
      name,
      email,
      password,
    };
    const created = await client.user.create({
      data: { name: user.name, email: user.email, role },
    });
    user.id = created.id;
    if (activated) {
      const token = new URL(await newLink(user.id)).hash.slice(1);
      await setPasswordFromLink(
        client,
        { token, password: user.password },
        hashPassword,
      );
    }
    return user;
  }

  // A team, with the coaches it belongs to. Names are unique per call, so a
  // test never collides with another run in the shared database.
  async function newTeam({
    name,
    coachIds = [],
  }: {
    name: string;
    coachIds?: string[];
  }) {
    return client.team.create({
      data: {
        name,
        coaches:
          coachIds.length === 0
            ? undefined
            : { connect: coachIds.map((id) => ({ id })) },
      },
    });
  }

  return { newUser, newLink, newTeam, client };
}

export type Accounts = ReturnType<typeof createAccounts>;

export const test = base.extend<{ clientIp: string }, { accounts: Accounts }>({
  accounts: [
    async ({ browserName: _ }, use) => {
      const { E2E_DATABASE_URL } = parseE2eEnv(process.env);
      const client = createClient(E2E_DATABASE_URL);
      await use(createAccounts(client));
      await client.$disconnect();
    },
    { scope: "worker" },
  ],
  // Sign-in is limited per client address, so each test gets its own. These
  // come from 198.18.0.0/15, a range reserved for tests.
  clientIp: async ({ browserName: _ }, use) => {
    await use(
      `198.${randomInt(18, 20)}.${randomInt(256)}.${randomInt(1, 255)}`,
    );
  },
  extraHTTPHeaders: async ({ clientIp }, use) => {
    await use({ "x-forwarded-for": clientIp });
  },
});

export async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  const submit = page.getByRole("button", { name: "Se connecter" });
  // An activation's arrival toast sits over this button on a phone, and its
  // entry animation can take the pointerup, leaving the form unsent: dispatch
  // the button's own click, which the moving overlay cannot take
  // (docs/lessons-learned.md, L29). Enabled also means hydrated: the button is
  // disabled until then.
  await expect(submit).toBeEnabled();
  await submit.dispatchEvent("click");
}

export async function signIn(
  page: Page,
  user: TestUser,
  { keepToasts = false }: { keepToasts?: boolean } = {},
) {
  await page.goto("/sign-in");
  await fillSignIn(page, user.email, user.password);
  await expect(page).toHaveURL("/portal");
  await expect(
    page.getByRole("heading", { level: 1, name: `Bonjour ${user.name}` }),
  ).toBeVisible();
  // Signing in flashes a success toast on arrival. It never times out in the
  // test browser and covers the phone's tab bar, so wait for it and clear the
  // stack before a test clicks a control underneath
  // (docs/lessons-learned.md, L29). A test that checks the toast keeps it.
  await expect(toast(page, "Connexion réussie.").last()).toBeVisible();
  if (!keepToasts) {
    await closeToasts(page);
  }
}

// A toast, as opposed to the same words elsewhere on the page.
export function toast(page: Page, text: string) {
  return page
    .getByRole("region", { name: "Notifications" })
    .getByText(text, { exact: true });
}

// The toast stack covers the bottom of a phone screen, where a form's last
// button sits, so close it before clicking that button
// (docs/lessons-learned.md, L29). Address the buttons by slot: the role engine
// cannot see the portal's buttons. A stacked toast covers the close button of
// the one under it and both are moving, so call the button's own click instead
// of aiming a pointer at it. A toast may leave on its own while this runs: the
// click's short timeout covers that, and the poll below decides whether the
// stack shrank; without one, a vanished toast would wait for the test timeout.
export async function closeToasts(page: Page) {
  const toasts = page.locator("[data-slot='toast']");
  for (let count = await toasts.count(); count > 0; ) {
    await toasts
      .first()
      .locator("[data-slot='toast-close']")
      .dispatchEvent("click", { bubbles: true }, { timeout: 2_000 })
      .catch(() => {});
    await expect.poll(() => toasts.count()).toBeLessThan(count);
    count = await toasts.count();
  }
}

export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

// The shell's navigation: the four tabs on a phone, the coach links at the top
// of a computer. Both use the same accessible name (docs/DECISIONS.md, 055).
export function mainNav(page: Page) {
  return page.getByRole("navigation", { name: "Navigation principale" });
}

export function mainNavLink(page: Page, name: string | RegExp) {
  return mainNav(page).getByRole("link", { name, exact: true });
}

export function accountDialog(page: Page) {
  return page.getByRole("dialog", { name: "Mon compte" });
}

export async function openAccountMenu(page: Page) {
  await page
    .getByRole("button", { name: "Mon compte" })
    .filter({ visible: true })
    .click();
  await expect(accountDialog(page)).toBeVisible();
}

// Gestion is reached from the account menu, for an admin only. The page's own
// links then lead to each Gestion screen.
export async function openManage(page: Page) {
  // A toast from the page just left can cover the hub's lower links on a phone.
  await closeToasts(page);
  await openAccountMenu(page);
  await accountDialog(page)
    .getByRole("link", { name: "Gestion du club" })
    .click();
  await expect(page).toHaveURL("/portal/manage");
}

// A row of the Gestion hub's sections. Scoped to a section because a counter
// can carry the same words (« Réservations ouvertes », « Manquants ou abîmés »).
export function manageSectionLink(page: Page, name: string | RegExp) {
  return page.getByRole("main").locator("section").getByRole("link", { name });
}

export async function signOut(page: Page) {
  await closeToasts(page);
  await openAccountMenu(page);
  await accountDialog(page)
    .getByRole("button", { name: "Se déconnecter" })
    .click();
  await expect(page).toHaveURL("/sign-in");
}

// The catalogue's filters: a bottom sheet on a phone, a column on a computer.
// Both read the same controls, so these helpers keep a test free of the layout
// (docs/DECISIONS.md, 055).
function catalogueFilterSheet(page: Page) {
  return page.locator("[data-slot='dialog-content']");
}

async function openCatalogueSheet(page: Page) {
  // The page streams its content: wait for the catalogue itself before asking
  // which layout it drew.
  await expect(page.getByLabel("Nom du costume")).toBeVisible();
  const trigger = page.getByRole("button", { name: /^Filtres/ });
  if (!(await trigger.isVisible())) {
    return false;
  }
  await trigger.click();
  await expect(catalogueFilterSheet(page)).toBeVisible();
  return true;
}

// Sets the filters the sheet holds, then applies them. On a computer each
// choice applies at once, so pass one at a time there.
export async function setCatalogueFilters(
  page: Page,
  choices: {
    size?: string;
    color?: string;
  },
) {
  if (await openCatalogueSheet(page)) {
    const sheet = catalogueFilterSheet(page);
    if (choices.size) {
      await sheet
        .getByRole("button", { name: choices.size, exact: true })
        .click();
    }
    if (choices.color) {
      await sheet
        .getByRole("button", { name: choices.color, exact: true })
        .click();
    }
    await sheet
      .getByRole("button", { name: /^(Voir le|Voir les|Aucun costume)/ })
      .click();
    await expect(sheet).toBeHidden();
    return;
  }

  // A radio is visually hidden under its chip: click the chip's words, which
  // toggles it without a pointer check on a 1 px input.
  const form = page.locator("[data-slot='catalogue-filters']");
  if (choices.size) {
    await form.getByText(choices.size, { exact: true }).click();
  }
  if (choices.color) {
    await form.getByText(choices.color, { exact: true }).click();
  }
  await page.getByRole("button", { name: "Filtrer", exact: true }).click();
  await page.waitForLoadState("networkidle");
}

export async function chooseCatalogueCategory(
  page: Page,
  label: string | "all",
) {
  await expect(page.getByLabel("Nom du costume")).toBeVisible();
  const chip = page.getByRole("link", {
    name: label === "all" ? "Tous" : label,
    exact: true,
  });
  // The chips stay in the document on a computer, hidden behind the sidebar:
  // only a chip on screen is a phone's (docs/lessons-learned.md, L6).
  if (await chip.first().isVisible()) {
    await chip.click();
    return;
  }
  await page
    .locator("[data-slot='catalogue-filters']")
    .getByText(label === "all" ? "Toutes les catégories" : label, {
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Filtrer", exact: true }).click();
  await page.waitForLoadState("networkidle");
}

// A size chip on a costume's screen, then the one « Ajouter au panier ».
export async function addCostumeToBasket(
  page: Page,
  sizeLabel: string,
  quantity = 1,
) {
  await page
    .getByRole("button", { name: `Taille ${sizeLabel}`, exact: true })
    .click();
  await page.getByLabel("Quantité").fill(String(quantity));
  await page
    .getByRole("button", { name: "Ajouter au panier", exact: true })
    .click();
}

// The basket's link differs between the tab bar and the top bar, and its
// accessible name carries the line count once the basket has one.
export function basketLink(page: Page) {
  return page
    .getByRole("link", { name: /^Panier/ })
    .filter({ visible: true })
    .first();
}

// The logo leads home from every screen, including a focused one that has no
// tab bar (docs/DECISIONS.md, 055).
export function homeLink(page: Page) {
  return page.locator('a[href="/portal"]').filter({ visible: true }).first();
}

// « Mes réservations » on a computer, « Réservations » in the phone's tab bar.
export function reservationsLink(page: Page) {
  return page
    .getByRole("link", { name: /^(Réservations|Mes réservations)$/ })
    .filter({ visible: true })
    .first();
}
