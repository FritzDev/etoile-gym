import { expect, expectNoSidewaysScroll, test } from "./support/test.ts";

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

test("an unknown address answers 404 in French", async ({ page }) => {
  const response = await page.goto("/page-inconnue");

  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { level: 1, name: "Page introuvable" }),
  ).toBeVisible();
  await expect(page.getByText("This page could not be found")).toHaveCount(0);
  await page.getByRole("link", { name: "Retour à l’accueil" }).click();
  // The home page leads a visitor to sign-in.
  await expect(page).toHaveURL("/sign-in");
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
