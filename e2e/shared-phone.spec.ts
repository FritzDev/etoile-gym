// What must not be left behind for the next person holding the same phone.
import { openLink } from "./support/links.ts";
import {
  closeToasts,
  expect,
  fillSignIn,
  signIn,
  test,
  toast,
} from "./support/test.ts";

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

// Only what is after "#" changes, so the browser does not load the page again.
test("another link in the same tab does not keep a typed password", async ({
  page,
}) => {
  await page.goto("/activate#first-link");
  const field = page.getByLabel("Nouveau mot de passe", { exact: true });
  await expect(
    page.getByRole("button", { name: "Enregistrer le mot de passe" }),
  ).toBeEnabled();
  await field.fill("typed-by-someone-else");
  await page.getByRole("button", { name: "Afficher le mot de passe" }).click();

  await page.goto("/activate#second-link");

  await expect(field).toHaveValue("");
  // Shown in clear by the first person: hidden again for the next.
  await expect(field).toHaveAttribute("type", "password");
});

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
  await openLink(page, await accounts.newLink(second.id));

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
  // The warning toast sits over the bottom of the card on a phone and would
  // intercept the only action; the same message stays inline
  // (docs/lessons-learned.md, L29).
  await closeToasts(page);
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

// A transient message is exposed as a status or alert, not opened as a dialog:
// a failure is an alert, everything else a polite status. This proves the role
// assistive technology reads, not what a screen reader says: that check was
// not made (see the pull request).
test("toasts expose a status or alert role, never a dialog", async ({
  page,
  accounts,
}) => {
  const toastRoot = (text: string) =>
    page.locator("[data-slot='toast']").filter({ hasText: text });

  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(
    toastRoot("Saisissez une adresse e-mail valide."),
  ).toHaveAttribute("role", "alert");

  await signIn(page, await accounts.newUser(), { keepToasts: true });
  await expect(toastRoot("Connexion réussie.")).toHaveAttribute(
    "role",
    "status",
  );
  await expect(page.locator("[data-slot='toast'][role='dialog']")).toHaveCount(
    0,
  );
});
