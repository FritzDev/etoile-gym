import type { APIRequestContext, Page } from "@playwright/test";
import { ICON_COLOUR } from "../src/app/icon-colour.ts";
import {
  expect,
  expectNoSidewaysScroll,
  signIn,
  test,
} from "./support/test.ts";

test("the sign-in page is in French and fits the screen", async ({ page }) => {
  const response = await page.goto("/sign-in");

  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page).toHaveTitle("Connexion · Etoile Gym");
  await expect(
    page.getByRole("heading", { level: 1, name: "Connexion" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("the activation page fits the screen", async ({ page }) => {
  await page.goto("/activate");

  await expect(
    page.getByRole("heading", { level: 1, name: "Choisir un mot de passe" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test.describe("the club's identity", () => {
  for (const path of ["/sign-in", "/activate"]) {
    test(`${path} shows the logo and the name from 360 to 1280 px`, async ({
      page,
    }) => {
      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: 740 });
        await page.goto(path);

        const logo = page.locator("main img");
        await expect(logo).toHaveCount(1);
        // Decorative: the name is written next to it, and is read once.
        await expect(logo).toHaveAttribute("alt", "");
        // Intrinsic size, so the logo's space exists before it loads.
        await expect(logo).toHaveAttribute("width", "56");
        await expect(logo).toHaveAttribute("height", "56");
        await expect
          .poll(() =>
            logo.evaluate((image: HTMLImageElement) => image.naturalWidth),
          )
          .toBeGreaterThan(0);
        await expect(
          page.getByText("Etoile Gym", { exact: true }),
        ).toBeVisible();
        await expect(
          page.getByText("Espace comité", { exact: true }),
        ).toBeVisible();
        await expectNoSidewaysScroll(page);
      }
    });
  }

  // `body()` returns the decompressed bytes, which is the figure a browser
  // downloads. Both headers must show the small copy: checking only /sign-in
  // would let the portal go back to the supplied file unnoticed.
  async function expectSmallLogo(
    page: Page,
    request: APIRequestContext,
    selector: string,
  ) {
    const src = await page.locator(selector).getAttribute("src");
    expect(src).toBeTruthy();

    const response = await request.get(src ?? "");
    expect(response.status()).toBe(200);
    expect((await response.body()).byteLength).toBeLessThan(30 * 1024);
  }

  test("the sign-in logo file is below 30 KB", async ({ page, request }) => {
    await page.goto("/sign-in");
    await expectSmallLogo(page, request, "main img");
  });

  test("the portal header serves the logo file below 30 KB", async ({
    page,
    request,
    accounts,
  }) => {
    await signIn(page, await accounts.newUser());
    await expectSmallLogo(page, request, "header img");
  });

  test("the tab shows the club's blue star", async ({ page, request }) => {
    await page.goto("/sign-in");

    const icon = page.locator("link[rel='icon']").first();
    await expect(icon).toHaveAttribute("type", "image/svg+xml");
    const href = await icon.getAttribute("href");
    expect(href).toBeTruthy();

    const response = await request.get(href ?? "");
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain(ICON_COLOUR);
  });
});

test("an unknown address answers 404 in French", async ({ page }) => {
  const response = await page.goto("/page-inconnue");

  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { level: 1, name: "Page introuvable" }),
  ).toBeVisible();
  await expect(page.getByText("This page could not be found")).toHaveCount(0);
  // A visitor who is not signed in cannot use the catalogue: the public screen
  // offers only the way home, and does not claim an article was archived.
  await expect(
    page.getByRole("link", { name: "Voir le catalogue" }),
  ).toHaveCount(0);
  await expect(page.getByText(/article a été archivé/)).toHaveCount(0);
  await page.getByRole("link", { name: "Retour à l’accueil" }).click();
  // The home page leads a visitor to sign-in.
  await expect(page).toHaveURL("/sign-in");
});

test("the portal's not-found leads home and to the catalogue", async ({
  page,
  accounts,
}) => {
  await signIn(page, await accounts.newUser());
  // The catalogue's detail calls notFound() for an id it cannot read, so the
  // portal's own not-found is the one shown.
  await page.goto("/portal/catalogue/pas-un-identifiant");

  await expect(
    page.getByRole("heading", { level: 1, name: "Page introuvable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Retour à l’accueil" }),
  ).toHaveAttribute("href", "/portal");
  await expect(
    page.getByRole("link", { name: "Voir le catalogue" }),
  ).toHaveAttribute("href", "/portal/catalogue");
  await expectNoSidewaysScroll(page);
});

// The e2e build is made without a Sentry DSN, so the app it serves reports
// nothing anywhere (docs/DECISIONS.md, 073). This also guards the response
// headers: no Content Security Policy is set today, and one that appears must
// allow the report requests.
test("no error report leaves the served app", async ({ page, accounts }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));

  const response = await page.goto("/");
  const policy = response?.headers()["content-security-policy"];
  expect(
    policy === undefined || policy.includes("sentry.io"),
    `content-security-policy: ${policy ?? "none"}`,
  ).toBe(true);

  await signIn(page, await accounts.newUser());
  await page.goto("/portal/catalogue/pas-un-identifiant");
  await expect(
    page.getByRole("heading", { level: 1, name: "Page introuvable" }),
  ).toBeVisible();

  expect(requests.filter((url) => url.includes("sentry"))).toEqual([]);
});

// Without this, the browser would send the form itself, with the password in the
// address of a GET request.
test.describe("before the page's scripts run", () => {
  test.use({ javaScriptEnabled: false });

  for (const [path, button] of [
    ["/sign-in", "Se connecter"],
    ["/activate", "Enregistrer le mot de passe"],
  ] as const) {
    test(`the form on ${path} cannot be sent`, async ({ page }) => {
      await page.goto(path);

      await expect(page.getByRole("button", { name: button })).toBeDisabled();
      await expect(page.locator("form")).toHaveAttribute("method", "post");
    });
  }
});
