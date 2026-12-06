import { ACTIVATION_LINK_DAYS } from "../src/lib/auth/activation-link.ts";
import { expect, expectNoSidewaysScroll, test } from "./support/test.ts";

// The two layouts of the first screens (docs/design/redesign/, shared screens).
// The boards draw phones at 390 px and computers at 1280 px.
test("sign-in follows the phone and the computer boards", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sign-in");

  // The logo keeps the size and the empty alternative text of decision 043.
  const logo = page.getByTestId("club-logo");
  await expect(logo).toHaveAttribute("alt", "");
  expect(await logo.boundingBox()).toMatchObject({ width: 56, height: 56 });
  await expect(page.getByText("Espace comité", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "Connexion" }),
  ).toBeVisible();
  await expect(page.getByLabel("Adresse e-mail")).toBeVisible();
  await expect(page.getByLabel("Mot de passe", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Se connecter" }),
  ).toBeVisible();
  await expect(
    page.getByText("Les costumes du gala, réservés en quelques gestes."),
  ).toBeHidden();
  await expectNoSidewaysScroll(page);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(
    page.getByText("Les costumes du gala, réservés en quelques gestes."),
  ).toBeVisible();
  // The navy cover keeps its own background once main turns white (L48).
  await expect(page.locator("main > section").first()).toHaveCSS(
    "background-color",
    "rgb(3, 32, 56)",
  );
  await expect(
    page.getByText("Les costumes du gala, réservés en quelques gestes."),
  ).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(
    page.getByRole("button", { name: "Se connecter" }),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("activation follows the phone and the computer boards and states the link's expiry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/activate");

  await expect(
    page.getByRole("heading", { level: 1, name: "Choisir un mot de passe" }),
  ).toBeVisible();
  await expect(page.getByText("Bienvenue", { exact: true })).toBeVisible();
  await expect(
    page.getByText(new RegExp(`expire dans ${ACTIVATION_LINK_DAYS} jours?`)),
  ).toBeVisible();
  await expect(page.getByLabel("Nouveau mot de passe")).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByText("Bienvenue.", { exact: true })).toBeVisible();
  // The navy cover keeps its own background once main turns white (L48).
  await expect(page.locator("main > section").first()).toHaveCSS(
    "background-color",
    "rgb(3, 32, 56)",
  );
  await expect(page.getByText("Bienvenue.", { exact: true })).toHaveCSS(
    "color",
    "rgb(255, 255, 255)",
  );
  await expect(
    page.getByText(new RegExp(`expire dans ${ACTIVATION_LINK_DAYS} jours?`)),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});
