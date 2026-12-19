import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  type Accounts,
  accountDialog,
  appUrl,
  expect,
  expectNoSidewaysScroll,
  fillSignIn,
  mainNav,
  openAccountMenu,
  openManage,
  signIn,
  test,
  toast,
} from "./support/test.ts";

const homeText = "Parcourir le catalogue";
const manageText = "Réservations à traiter";
const newAccountText = "Un lien d’activation sera créé";
const wrongCredentials = "Adresse e-mail ou mot de passe incorrect.";
const tooMany = "Trop de tentatives. Patientez une minute, puis réessayez.";

test.describe("a visitor", () => {
  for (const path of [
    "/",
    "/portal",
    "/portal/catalogue",
    "/portal/basket",
    "/portal/reservations",
    "/portal/manage",
    "/portal/manage/accounts",
    "/portal/manage/accounts/new",
    "/portal/manage/catalogue",
    "/portal/manage/catalogue/new",
    "/portal/manage/booking-window",
    "/portal/manage/reservations",
    "/portal/manage/teams",
    "/portal/manage/teams/new",
    "/portal/manage/colours",
    "/portal/manage/colours/new",
    "/portal/manage/categories",
    "/portal/manage/categories/new",
    "/portal/manage/losses",
  ]) {
    test(`is led from ${path} to sign-in`, async ({ page }) => {
      await page.goto(path);

      await expect(page).toHaveURL("/sign-in");
      await expect(
        page.getByRole("button", { name: "Se connecter" }),
      ).toBeVisible();
    });
  }

  // The server streams its redirect after a loading screen, so check what it
  // actually sends: a page load, and the request of an in-app navigation.
  for (const headers of [{}, { rsc: "1" }] as Record<string, string>[]) {
    test(`receives no protected content ${JSON.stringify(headers)}`, async ({
      request,
    }) => {
      for (const [path, ...secrets] of [
        ["/portal", homeText],
        ["/portal/catalogue", "Nom de l’article"],
        ["/portal/basket", "Le panier ne réserve rien"],
        ["/portal/reservations", "Aucune réservation"],
        ["/portal/manage", manageText],
        ["/portal/manage/accounts/new", newAccountText],
        ["/portal/manage/catalogue", "Ajouter un article"],
        ["/portal/manage/catalogue/new", "Créer l’article"],
        ["/portal/manage/booking-window", "Enregistrer la période"],
        ["/portal/manage/reservations", "Coach, équipe ou article"],
        // The header's add button is static, like Accounts': the protected
        // child is what must not arrive.
        ["/portal/manage/teams", "Nom de l’équipe"],
        ["/portal/manage/teams/new", "Créer l’équipe"],
        ["/portal/manage/colours", "Nom de la couleur"],
        ["/portal/manage/colours/new", "Créer la couleur"],
        ["/portal/manage/categories", "Nom de la catégorie"],
        ["/portal/manage/categories/new", "Créer la catégorie"],
        [
          "/portal/manage/losses",
          // The page renders one branch or the other, so check both.
          "Aucun article manquant ou abîmé.",
          "Manquant ou abîmé",
        ],
      ] as const) {
        const response = await request.get(path, { headers });
        const body = await response.text();

        for (const secret of secrets) {
          expect(body).not.toContain(secret);
        }
        expect(body).not.toContain("Se déconnecter");
      }
    });
  }
});

test("a coach sees their tabs only and cannot open the admin area", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const coach = await accounts.newUser({ role: "COACH" });
  await signIn(page, coach);
  await expect(mainNav(page).getByRole("link")).toHaveText([
    "Accueil",
    "Catalogue",
    "Panier",
    "Réservations",
  ]);
  // Gestion is in the account menu, and a coach does not get it there either.
  await openAccountMenu(page);
  await expect(
    accountDialog(page).getByRole("link", { name: "Gestion du club" }),
  ).toHaveCount(0);
  await expect(
    accountDialog(page).getByText("Coach", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/portal/manage");

  await expect(
    page.getByRole("heading", { level: 1, name: "Page introuvable" }),
  ).toBeVisible();
  await expect(page.getByText(manageText)).toHaveCount(0);
  // Managing the catalogue and the booking window is an admin tool.
  for (const path of [
    "/portal/manage/catalogue",
    "/portal/manage/catalogue/new",
    "/portal/manage/booking-window",
    "/portal/manage/reservations",
    "/portal/manage/teams",
    "/portal/manage/teams/new",
    "/portal/manage/colours",
    "/portal/manage/colours/new",
    "/portal/manage/categories",
    "/portal/manage/categories/new",
    "/portal/manage/losses",
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { level: 1, name: "Page introuvable" }),
    ).toBeVisible();
    // The coach's own Catalogue tab stays; the admin catalogue heading does not.
    await expect(
      page
        .getByRole("main")
        .getByRole("heading", { level: 1, name: "Catalogue" }),
    ).toHaveCount(0);
    await expect(page.getByText("Période de réservation")).toHaveCount(0);
    await expect(page.getByText("Coach, équipe ou article")).toHaveCount(0);
    await expect(page.getByText("Manquants ou abîmés")).toHaveCount(0);
  }
  // The session cookie is the only difference with a visitor here.
  for (const headers of [{}, { rsc: "1" }] as Record<string, string>[]) {
    const response = await page.request.get("/portal/manage", { headers });
    expect(await response.text()).not.toContain(manageText);
  }
});

test("an admin reaches the admin area from the account menu", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  // The computer's bar has the three coach links; Gestion is not one of them.
  await expect(mainNav(page).getByRole("link")).toHaveText([
    "Accueil",
    "Catalogue",
    "Mes réservations",
  ]);

  await openManage(page);

  await expect(page).toHaveURL("/portal/manage");
  await expect(page.getByText(manageText)).toBeVisible();
  // The Gestion side menu marks the hub, and no tab is active.
  await expect(
    page
      .getByRole("navigation", { name: "Gestion" })
      .getByRole("link", { name: "Tableau de bord" }),
  ).toHaveAttribute("aria-current", "page");
  await expectNoSidewaysScroll(page);
  // The same requests as a visitor's and a coach's, below and above: they do
  // carry the text for an admin, so its absence for others means something.
  for (const headers of [{}, { rsc: "1" }] as Record<string, string>[]) {
    const response = await page.request.get("/portal/manage", { headers });
    expect(await response.text()).toContain(manageText);
  }

  await page.goto("/");
  await expect(page).toHaveURL("/portal");
  await page.goto("/sign-in");
  await expect(page).toHaveURL("/portal");
});

test.describe("a deactivated account", () => {
  test("loses its open session on the next page", async ({
    page,
    accounts,
  }) => {
    const user = await accounts.newUser({ role: "ADMIN" });
    await signIn(page, user);
    await accounts.client.user.update({
      where: { id: user.id },
      data: { deactivatedAt: new Date() },
    });

    await openAccountMenu(page);
    await accountDialog(page)
      .getByRole("link", { name: "Gestion du club" })
      .click();

    await expect(page).toHaveURL("/sign-in");
    await expect(page.getByText(manageText)).toHaveCount(0);
  });

  test("cannot sign in, and gets the same message", async ({
    page,
    accounts,
  }) => {
    const user = await accounts.newUser();
    await accounts.client.user.update({
      where: { id: user.id },
      data: { deactivatedAt: new Date() },
    });
    await page.goto("/sign-in");

    await fillSignIn(page, user.email, user.password);

    await expect(toast(page, wrongCredentials)).toBeVisible();
    await expect(page).toHaveURL("/sign-in");
    expect(
      await accounts.client.session.count({ where: { userId: user.id } }),
    ).toBe(0);
  });
});

// Headless browsers rarely restore a page from memory, so the event that a real
// restore fires is sent by hand.
test("a page restored from the browser's memory is checked again", async ({
  page,
  accounts,
}) => {
  const user = await signedInCoach(page, accounts);
  await accounts.client.session.deleteMany({ where: { userId: user.id } });

  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });

  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByRole("button", { name: "Mon compte" })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { level: 1, name: "Accueil" }),
  ).toHaveCount(0);
});

async function signedInCoach(page: Page, accounts: Accounts) {
  const user = await accounts.newUser();
  await signIn(page, user);
  return user;
}

// A shared cache between the server and the phone must never keep one person's
// page, and so serve it to someone else.
test("pages made for one person cannot be stored by a shared cache", async ({
  page,
  accounts,
}) => {
  const user = await accounts.newUser({ role: "ADMIN" });
  // The reservations page renders no account name, so it is recognised by the
  // team of a reservation the user made.
  const teamName = `Équipe cache ${randomUUID().slice(0, 8)}`;
  const team = await accounts.newTeam({ name: teamName, coachIds: [user.id] });
  await accounts.client.reservation.create({
    data: {
      coachId: user.id,
      teamId: team.id,
      teamName,
      submissionId: randomUUID(),
      confirmationResult: { lines: [] },
    },
  });
  await signIn(page, user);

  const pages = [
    ["/portal", user.name],
    ["/portal/catalogue", user.name],
    ["/portal/manage", user.name],
    ["/portal/reservations", teamName],
  ] as const;

  for (const [path, text] of pages) {
    // A page load, and the data of an in-app navigation.
    for (const headers of [{}, { rsc: "1" }] as Record<string, string>[]) {
      const response = await page.request.get(path, { headers });

      // The response being judged is the one that carries the person's page.
      expect(await response.text(), path).toContain(text);
      const cacheControl = response.headers()["cache-control"] ?? "";
      expect(cacheControl, path).toContain("private");
      expect(cacheControl, path).toContain("no-store");
    }
  }
});

// The same server under another name than BETTER_AUTH_URL: sign-in is refused
// because of the address, which must not be reported as a wrong password.
test("opening the app at another address does not blame the password", async ({
  page,
  accounts,
}) => {
  const user = await accounts.newUser();
  const otherAddress = new URL(appUrl);
  otherAddress.hostname = "127.0.0.1";
  await page.goto(`${otherAddress.origin}/sign-in`);
  const answer = page.waitForResponse("**/api/auth/sign-in/email");

  await fillSignIn(page, user.email, user.password);

  expect((await answer).status()).toBe(403);
  await expect(toast(page, "La connexion a échoué. Réessayez.")).toBeVisible();
  await expect(page.getByText(wrongCredentials)).toHaveCount(0);
});

test("a wrong password gets a French message", async ({ page, accounts }) => {
  const user = await accounts.newUser();
  await page.goto("/sign-in");

  await fillSignIn(page, user.email, "not-the-password");

  await expect(toast(page, wrongCredentials)).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    wrongCredentials,
  );
  await expect(page).toHaveURL("/sign-in");
});

test("too many attempts are refused, even with the right password", async ({
  page,
  accounts,
}) => {
  const user = await accounts.newUser();
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await page.request.post("/api/auth/sign-in/email", {
      headers: { origin: appUrl },
      data: { email: user.email, password: "not-the-password" },
    });
    statuses.push(response.status());
  }
  expect(statuses).toEqual(Array.from({ length: 10 }, () => 401));
  await page.goto("/sign-in");

  await fillSignIn(page, user.email, user.password);

  await expect(toast(page, tooMany)).toBeVisible();
  await expect(page).toHaveURL("/sign-in");
});

test("the session cookie is HttpOnly and lasts weeks", async ({
  page,
  context,
  accounts,
}) => {
  await signIn(page, await accounts.newUser());

  const cookies = await context.cookies();
  const session = cookies.find((cookie) =>
    cookie.name.endsWith("session_token"),
  );

  expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  const days = ((session?.expires ?? 0) - Date.now() / 1000) / 86_400;
  expect(days).toBeGreaterThan(59);
  expect(days).toBeLessThanOrEqual(60);
  // Secure comes with https://: see src/lib/auth/auth-route.integration.test.ts.
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    "session_token",
  );
});

test.describe("the library's own endpoints", () => {
  const blocked = [
    "sign-up/email",
    "update-user",
    "change-password",
    "change-email",
    "delete-user",
    "request-password-reset",
    "reset-password",
    "sign-in/social",
    "revoke-sessions",
  ];

  test("answer 404, including public sign-up", async ({
    request,
    accounts,
  }) => {
    const before = await accounts.client.user.count({
      where: { email: "intruder@example.com" },
    });

    for (const path of blocked) {
      const response = await request.post(`/api/auth/${path}`, {
        headers: { origin: appUrl },
        data: {
          name: "Intruder",
          email: "intruder@example.com",
          password: "a-long-enough-password",
          role: "ADMIN",
        },
      });
      expect(response.status(), path).toBe(404);
    }
    for (const path of ["get-session", "list-sessions", "ok", "error"]) {
      const response = await request.get(`/api/auth/${path}`);
      expect(response.status(), path).toBe(404);
    }

    expect(before).toBe(0);
    expect(
      await accounts.client.user.count({
        where: { email: "intruder@example.com" },
      }),
    ).toBe(0);
  });

  test("refuse a sign-in sent from another site", async ({
    request,
    accounts,
  }) => {
    const user = await accounts.newUser();

    const response = await request.post("/api/auth/sign-in/email", {
      headers: {
        origin: "https://attacker.example.com",
        "sec-fetch-site": "cross-site",
        "sec-fetch-mode": "cors",
      },
      data: { email: user.email, password: user.password },
    });

    expect(response.status()).toBe(403);
    expect(response.headers()["set-cookie"]).toBeUndefined();
  });
});

// An account's name and email must reach admins only.
test("the account pages send their content to admins only", async ({
  page,
  accounts,
  request,
}) => {
  const listed = await accounts.newUser();
  const coach = await accounts.newUser();
  const admin = await accounts.newUser({ role: "ADMIN" });
  // The list is read one page at a time (docs/DECISIONS.md, 048), so the
  // account is asked for by its e-mail instead of assuming it sits on the
  // first page, whose order is shared with every other account.
  const paths = [
    `/portal/manage/accounts?q=${encodeURIComponent(listed.email)}`,
    `/portal/manage/accounts/${listed.id}`,
  ];
  // A page load, and the request of an in-app navigation.
  const variants: Record<string, string>[] = [{}, { rsc: "1" }];
  const bodies = async (client: typeof request) => {
    const found: string[] = [];
    for (const path of paths) {
      for (const headers of variants) {
        found.push(await (await client.get(path, { headers })).text());
      }
    }
    return found;
  };

  for (const body of await bodies(request)) {
    expect(body).not.toContain(listed.email);
  }
  await signIn(page, coach);
  for (const body of await bodies(page.request)) {
    expect(body).not.toContain(listed.email);
  }
  await page.goto(`/portal/manage/accounts/${listed.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Page introuvable" }),
  ).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, admin);
  // The same requests do carry it for an admin.
  for (const body of await bodies(page.request)) {
    expect(body).toContain(listed.email);
  }
});

for (const id of ["not-an-id", "01932f3e-7b2a-7c10-9d4e-2f6a8b1c3d5e"]) {
  test(`an admin gets « Page introuvable » for the account ${id}`, async ({
    page,
    accounts,
  }) => {
    await signIn(page, await accounts.newUser({ role: "ADMIN" }));

    await page.goto(`/portal/manage/accounts/${id}`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Page introuvable" }),
    ).toBeVisible();
  });
}
