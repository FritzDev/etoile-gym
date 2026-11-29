// What must not be left behind for the next person holding the same phone.
import { expect, fillSignIn, signIn, test, toast } from "./support/test.ts";

// A browser can bring the sign-in page back from its memory when Back is
// pressed, with everything that was typed in it.
test("signing in leaves nothing typed behind in the form", async ({
  page,
  accounts,
}) => {
  const user = await accounts.newUser();
  // "204 No Content" keeps the browser on the page it is leaving, so its form
  // can be inspected as Back would find it.
  await page.route("**/portal", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({ status: 204 })
      : route.continue(),
  );
  await page.goto("/sign-in");
  const leaving = page.waitForRequest(
    (request) =>
      request.resourceType() === "document" &&
      new URL(request.url()).pathname === "/portal",
  );

  await fillSignIn(page, user.email, user.password);
  await leaving;

  await expect(page.getByLabel("Adresse e-mail")).toHaveValue("");
  await expect(page.getByLabel("Mot de passe", { exact: true })).toHaveValue(
    "",
  );
});

for (const [path, label] of [
  ["/sign-in", "Mot de passe"],
  ["/activate", "Nouveau mot de passe"],
] as const) {
  test(`${path} restored from the browser's memory is emptied`, async ({
    page,
  }) => {
    await page.goto(path);
    const field = page.getByLabel(label, { exact: true });
    await expect(
      page.getByRole("button", { name: /Se connecter|Enregistrer le mot/ }),
    ).toBeEnabled();
    await field.fill("typed-by-someone-else");

    await page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    });

    await expect(field).toHaveValue("");
  });
}

test("a session that could not be closed after activating is announced", async ({
  page,
  accounts,
}) => {
  const first = await accounts.newUser();
  const second = await accounts.newUser({ activated: false });
  await signIn(page, first);
  await page.route("**/api/auth/sign-out", (route) =>
    route.fulfill({ status: 500 }),
  );
  await page.goto(await accounts.newLink(second.id));

  await page.getByLabel("Nouveau mot de passe").fill(second.password);
  await page
    .getByRole("button", { name: "Enregistrer le mot de passe" })
    .click();

  const warning =
    "Mot de passe enregistré, mais la session ouverte sur cet appareil n’a pas pu être fermée. Si un autre compte est connecté, déconnectez-le.";
  await expect(toast(page, warning)).toBeVisible();
  // It stays on screen, and the next screen shows who is still signed in.
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(warning);
  expect(new URL(page.url()).pathname).toBe("/activate");
  await page.getByRole("link", { name: "Continuer" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Bonjour ${first.name}` }),
  ).toBeVisible();
});

test("an incomplete sign-in form also gets a toast", async ({ page }) => {
  await page.goto("/sign-in");

  await page.getByRole("button", { name: "Se connecter" }).click();

  await expect(
    toast(page, "Saisissez une adresse e-mail valide."),
  ).toBeVisible();
});
