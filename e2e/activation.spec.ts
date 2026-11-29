import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  type Accounts,
  expect,
  expectNoSidewaysScroll,
  fillSignIn,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const invalidLink =
  "Ce lien n’est plus valable. Demandez un nouveau lien à un gestionnaire. Si vous venez de choisir votre mot de passe, essayez de vous connecter.";
const passwordSaved = "Mot de passe enregistré. Vous pouvez vous connecter.";
const day = 24 * 60 * 60 * 1000;

const tokenOf = (url: string) => new URL(url).hash.slice(1);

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
  const requested: string[] = [];
  page.on("request", (request) => {
    requested.push(request.url(), request.headers().referer ?? "");
  });

  // Opened twice without submitting, as a chat app preview would.
  await page.goto(link);
  await expect(
    page.getByRole("heading", { level: 1, name: "Choisir un mot de passe" }),
  ).toBeVisible();
  await page.goto("about:blank");
  await page.goto(link);
  await choosePassword(page, user.password);

  await expect(page).toHaveURL("/sign-in");
  await expect(toast(page, passwordSaved)).toBeVisible();
  // The fragment never leaves the browser.
  expect(requested.join("\n")).not.toContain(tokenOf(link));

  await fillSignIn(page, user.email, user.password);

  await expect(page).toHaveURL("/portal");
  await expect(toast(page, "Connexion réussie.")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: `Bonjour ${user.name}` }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole("button", { name: "Se déconnecter" }).click();

  await expect(page).toHaveURL("/sign-in");
  await expect(toast(page, "Déconnexion réussie.")).toBeVisible();
  expect(
    await accounts.client.session.count({ where: { userId: user.id } }),
  ).toBe(0);

  // Back shows nothing of the signed-out account.
  await page.goBack();
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByText(`Bonjour ${user.name}`)).toHaveCount(0);
});

test.describe("a link that cannot be used", () => {
  const cases = {
    used: async (accounts: Accounts) => {
      const user = await accounts.newUser({ activated: false });
      const link = await accounts.newLink(user.id);
      await accounts.client.activationToken.updateMany({
        where: { userId: user.id },
        data: { usedAt: new Date() },
      });
      return link;
    },
    expired: async (accounts: Accounts) => {
      const user = await accounts.newUser({ activated: false });
      return accounts.newLink(user.id, new Date(Date.now() - 8 * day));
    },
    unknown: async () => `/activate#${randomBytes(32).toString("base64url")}`,
    "cut short": async () => "/activate#abc",
    "missing its token": async () => "/activate",
    replaced: async (accounts: Accounts) => {
      const user = await accounts.newUser({ activated: false });
      const link = await accounts.newLink(user.id);
      await accounts.newLink(user.id);
      return link;
    },
    "of a deactivated account": async (accounts: Accounts) => {
      const user = await accounts.newUser({ activated: false });
      const link = await accounts.newLink(user.id);
      await accounts.client.user.update({
        where: { id: user.id },
        data: { deactivatedAt: new Date() },
      });
      return link;
    },
  };

  for (const [name, createLink] of Object.entries(cases)) {
    test(`is rejected in French when ${name}`, async ({ page, accounts }) => {
      await page.goto(await createLink(accounts));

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
  await page.goto(await accounts.newLink(user.id));

  await choosePassword(page, "too-short");

  await expect(
    page
      .getByText("Le mot de passe doit contenir au moins 10 caractères.")
      .first(),
  ).toBeVisible();
  await choosePassword(page, user.password);
  await expect(page).toHaveURL("/sign-in");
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

  await page.goto(await accounts.newLink(user.id));
  await choosePassword(page, user.password);

  await expect(page).toHaveURL("/sign-in");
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
      await target.goto(link);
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

  await page.goto(await accounts.newLink(second.id));
  await choosePassword(page, second.password);

  await expect(page).toHaveURL("/sign-in");
  await expect(
    page.getByRole("button", { name: "Se connecter" }),
  ).toBeVisible();
  await page.goto("/portal");
  await expect(page).toHaveURL("/sign-in");
});
