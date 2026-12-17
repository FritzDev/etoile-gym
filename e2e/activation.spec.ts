import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  expectAddress,
  openLink,
  switchLink,
  watchRequests,
} from "./support/links.ts";
import {
  type Accounts,
  accountDialog,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  fillSignIn,
  openAccountMenu,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const invalidLink =
  "Ce lien n’est plus valable. Demandez un nouveau lien à un gestionnaire. Si vous venez de choisir votre mot de passe, essayez de vous connecter.";
const passwordSaved = "Mot de passe enregistré. Vous pouvez vous connecter.";
const day = 24 * 60 * 60 * 1000;

async function choosePassword(page: Page, password: string) {
  await page.getByLabel("Nouveau mot de passe").fill(password);
  await page
    .getByRole("button", { name: "Enregistrer le mot de passe" })
    .click();
}

test("a coach activates their account, signs in and signs out", async ({
  page,
  accounts,
}) => {
  const user = await accounts.newUser({ activated: false });
  const link = await accounts.newLink(user.id);
  const carriesToken = watchRequests(page);

  // Opened twice without submitting, as a chat app preview would.
  await openLink(page, link);
  await expect(
    page.getByRole("heading", { level: 1, name: "Choisir un mot de passe" }),
  ).toBeVisible();
  await page.goto("about:blank");
  await openLink(page, link);
  await choosePassword(page, user.password);

  await expectAddress(page, "/sign-in");
  await expect(toast(page, passwordSaved)).toBeVisible();
  // The fragment never leaves the browser.
  expect(carriesToken(link)).toBe(false);

  await fillSignIn(page, user.email, user.password);

  await expectAddress(page, "/portal");
  await expect(toast(page, "Connexion réussie.")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "Accueil" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  await closeToasts(page);
  await openAccountMenu(page);
  await accountDialog(page)
    .getByRole("button", { name: "Se déconnecter" })
    .click();

  await expectAddress(page, "/sign-in");
  await expect(toast(page, "Déconnexion réussie.")).toBeVisible();
  expect(
    await accounts.client.session.count({ where: { userId: user.id } }),
  ).toBe(0);

  // Back shows nothing of the signed-out account.
  await page.goBack();
  await expectAddress(page, "/sign-in");
  await expect(page.getByRole("button", { name: "Mon compte" })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { level: 1, name: "Accueil" }),
  ).toHaveCount(0);
});

test.describe("a link that cannot be used", () => {
  const cases = {
    used: async (page: Page, accounts: Accounts) => {
      const user = await accounts.newUser({ activated: false });
      const link = await accounts.newLink(user.id);
      await accounts.client.activationToken.updateMany({
        where: { userId: user.id },
        data: { usedAt: new Date() },
      });
      await openLink(page, link);
    },
    expired: async (page: Page, accounts: Accounts) => {
      const user = await accounts.newUser({ activated: false });
      const eightDaysAgo = new Date(Date.now() - 8 * day);
      await openLink(page, await accounts.newLink(user.id, eightDaysAgo));
    },
    // The next three are made up, so a failure may print them.
    unknown: async (page: Page) => {
      await page.goto(`/activate#${randomBytes(32).toString("base64url")}`);
    },
    "cut short": async (page: Page) => {
      await page.goto("/activate#abc");
    },
    "missing its token": async (page: Page) => {
      await page.goto("/activate");
    },
    replaced: async (page: Page, accounts: Accounts) => {
      const user = await accounts.newUser({ activated: false });
      const link = await accounts.newLink(user.id);
      await accounts.newLink(user.id);
      await openLink(page, link);
    },
    "of a deactivated account": async (page: Page, accounts: Accounts) => {
      const user = await accounts.newUser({ activated: false });
      const link = await accounts.newLink(user.id);
      await accounts.client.user.update({
        where: { id: user.id },
        data: { deactivatedAt: new Date() },
      });
      await openLink(page, link);
    },
  };

  for (const [name, open] of Object.entries(cases)) {
    test(`is rejected in French when ${name}`, async ({ page, accounts }) => {
      await open(page, accounts);

      await choosePassword(page, "a-long-enough-password");

      await expect(page.getByRole("main").getByRole("alert")).toHaveText(
        invalidLink,
      );
      await expect(toast(page, invalidLink)).toBeVisible();
      await expectNoSidewaysScroll(page);
    });
  }
});

test("a short password is refused and the link stays usable", async ({
  page,
  accounts,
}) => {
  const user = await accounts.newUser({ activated: false });
  await openLink(page, await accounts.newLink(user.id));

  await choosePassword(page, "too-short");

  await expect(
    page
      .getByText("Le mot de passe doit contenir au moins 12 caractères.")
      .first(),
  ).toBeVisible();
  await closeToasts(page);
  await choosePassword(page, user.password);
  await expectAddress(page, "/sign-in");
});

test("the form shows the strength meter live and refuses a weak password in French", async ({
  page,
  accounts,
}) => {
  const user = await accounts.newUser({ activated: false });
  await openLink(page, await accounts.newLink(user.id));
  const field = page.getByLabel("Nouveau mot de passe");
  const meter = page.getByRole("status").filter({
    hasText: "Force du mot de passe",
  });
  const bars = page.locator("[data-slot='password-strength'] > span");
  const hint = page.locator("#password-hint");

  await expect(bars).toHaveCount(4);
  await expect(meter).toContainText("Non renseignée");
  await expect(field).toHaveAttribute(
    "aria-describedby",
    "password-hint password-strength",
  );
  await expect(field).toHaveAttribute("maxlength", "128");
  await expect(hint).toHaveText(
    "Au moins 12 caractères, sans votre nom ni votre adresse e-mail",
  );
  await expect(hint).toHaveClass(/text-muted-foreground/);

  await field.fill("Password2026");
  await expect(meter).toContainText("Faible");
  await expect(hint).toHaveClass(/text-status-success-foreground/);

  await field.fill("Mnpzrtvxwqab3");
  await expect(meter).toContainText("Très forte");

  await field.fill("Password2026");
  await choosePassword(page, "Password2026");
  await expect(
    page
      .getByText("Ce mot de passe est trop courant. Choisissez-en un autre.")
      .first(),
  ).toBeVisible();
  await closeToasts(page);

  // Only the server knows the account's name.
  const personal = "camille-2026-secret";
  await choosePassword(page, personal);
  await expect(
    page
      .getByText(
        "Le mot de passe ne doit pas contenir votre nom ni votre adresse e-mail.",
      )
      .first(),
  ).toBeVisible();
  await expect(
    toast(
      page,
      "Le mot de passe ne doit pas contenir votre nom ni votre adresse e-mail.",
    ),
  ).toBeVisible();
  await closeToasts(page);

  await choosePassword(page, user.password);
  await expectAddress(page, "/sign-in");
});

test("the password can be shown while typing it", async ({ page }) => {
  await page.goto("/activate");
  const field = page.getByLabel("Nouveau mot de passe");
  await expect(field).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Afficher le mot de passe" }).click();

  await expect(field).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Masquer le mot de passe" }).click();
  await expect(field).toHaveAttribute("type", "password");
});

test("opening another link in the same tab shows the form again", async ({
  page,
  accounts,
}) => {
  const user = await accounts.newUser({ activated: false });
  await page.goto("/activate#abc");
  await choosePassword(page, user.password);
  await expect(
    page.getByRole("heading", { level: 1, name: "Lien non valable" }),
  ).toBeVisible();
  // The refusal's toast never leaves on its own in the test browser and can sit
  // over the next form's button: close the stack before using that form
  // (docs/lessons-learned.md, L29).
  await closeToasts(page);

  await switchLink(page, await accounts.newLink(user.id));
  await choosePassword(page, user.password);

  await expectAddress(page, "/sign-in");
});

test("one link submitted from two phones at once sets one password", async ({
  page,
  accounts,
  browser,
  clientIp,
}) => {
  const user = await accounts.newUser({ activated: false });
  const link = await accounts.newLink(user.id);
  const otherContext = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": clientIp },
  });
  const other = await otherContext.newPage();
  const pages = [page, other];
  await Promise.all(
    pages.map(async (target, index) => {
      await openLink(target, link);
      await target
        .getByLabel("Nouveau mot de passe")
        .fill(`${user.password}-${index}`);
    }),
  );

  await Promise.all(
    pages.map((target) =>
      target
        .getByRole("button", { name: "Enregistrer le mot de passe" })
        .click(),
    ),
  );

  await expect
    .poll(async () => {
      const outcomes = await Promise.all(
        pages.map(async (target) => {
          if (new URL(target.url()).pathname === "/sign-in") return "saved";
          return (await target.getByText("Lien non valable").count())
            ? "refused"
            : "waiting";
        }),
      );
      return outcomes.sort();
    })
    .toEqual(["refused", "saved"]);
  expect(
    await accounts.client.account.count({ where: { userId: user.id } }),
  ).toBe(1);
  await otherContext.close();
});

test("on a shared phone, activating signs the other person out", async ({
  page,
  accounts,
}) => {
  const first = await accounts.newUser();
  const second = await accounts.newUser({ activated: false });
  await signIn(page, first);

  await openLink(page, await accounts.newLink(second.id));
  await choosePassword(page, second.password);

  await expectAddress(page, "/sign-in");
  await expect(
    page.getByRole("button", { name: "Se connecter" }),
  ).toBeVisible();
  await page.goto("/portal");
  await expectAddress(page, "/sign-in");
});
