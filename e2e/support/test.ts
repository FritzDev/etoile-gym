import { randomInt, randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import type { PrismaClient } from "../../src/generated/prisma/client.ts";
import {
  issueActivationLink,
  setPasswordFromLink,
} from "../../src/lib/auth/activation-link.ts";
import { parseE2eEnv } from "../../src/lib/core/env.ts";
import { createClient } from "./database.ts";

export { expect };

export const appUrl = "http://localhost:3100";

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
    const user: TestUser = {
      id: "",
      name: role === "ADMIN" ? "Admin Exemple" : "Camille Exemple",
      email: `${role.toLowerCase()}-${unique}@example.com`,
      password: `test-${randomUUID()}`,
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
  await page.getByRole("button", { name: "Se connecter" }).click();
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

export async function signOut(page: Page) {
  await closeToasts(page);
  await openAccountMenu(page);
  await accountDialog(page)
    .getByRole("button", { name: "Se déconnecter" })
    .click();
  await expect(page).toHaveURL("/sign-in");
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
