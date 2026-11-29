import { expect, test } from "@playwright/test";

test("the home page is in French", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page).toHaveTitle("Etoile Gym");
  await expect(
    page.getByRole("heading", { level: 1, name: "Etoile Gym" }),
  ).toBeVisible();
  await expect(
    page.getByText("Le portail du comité arrive bientôt."),
  ).toBeVisible();
});

test("the home page does not scroll sideways", async ({ page }) => {
  await page.goto("/");

  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("an unknown address answers 404 in French", async ({ page }) => {
  const response = await page.goto("/page-inconnue");

  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { level: 1, name: "Page introuvable" }),
  ).toBeVisible();
  await expect(page.getByText("This page could not be found")).toHaveCount(0);
  await page.getByRole("link", { name: "Retour à l’accueil" }).click();
  await expect(page).toHaveURL("/");
});
