// Managing accounts, from the admin's phone to the coach's.
import { randomUUID } from "node:crypto";
import type { Browser, Locator, Page } from "@playwright/test";
import {
  browserHolds,
  expectAddress,
  expectBrowserForgets,
  linksShown,
  openLink,
  readNewLink,
  watchRequests,
} from "./support/links.ts";
import {
  type Accounts,
  accountDialog,
  appUrl,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  fillSignIn,
  homeLink,
  openAccountMenu,
  openManage,
  signIn,
  signOut,
  type TestUser,
  test,
  toast,
} from "./support/test.ts";

const accountsPath = "/portal/manage/accounts";
const copied = "Lien copié.";
const copyFailed =
  "La copie n’a pas fonctionné. Sélectionnez le lien et copiez-le.";
const shared = "Lien partagé.";
const shareFailed = "Le partage n’a pas fonctionné. Copiez le lien.";
const lastPassword = "un-nouveau-mot-de-passe";

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const main = (page: Page) => page.getByRole("main");
// Next.js keeps the pages left behind, hidden: only what is on screen counts.
const onScreen = (
  page: Page,
  text: string | RegExp,
  options?: { exact: boolean },
) => main(page).getByText(text, options).filter({ visible: true });
// The status label is more than its words: its tone must match too.
const toned = (page: Page, text: string) =>
  main(page)
    .locator("[data-tone]")
    .filter({ hasText: text })
    .filter({ visible: true });

// Shared by all the tests of a run, so names and emails are never reused.
function invented() {
  const unique = randomUUID();
  return {
    name: `Sacha Exemple ${unique.slice(0, 8)}`,
    email: `sacha-${unique}@example.com`,
  };
}

async function signedInAdmin(page: Page, accounts: Accounts) {
  const admin = await accounts.newUser({ role: "ADMIN" });
  await signIn(page, admin);
  return admin;
}

// Another person on their own phone, with their own address for sign-in limits.
async function otherPhone(browser: Browser) {
  const context = await browser.newContext({
    extraHTTPHeaders: {
      "x-forwarded-for": `198.19.${Math.floor(Math.random() * 250)}.${
        1 + Math.floor(Math.random() * 250)
      }`,
    },
  });
  return context.newPage();
}

async function openAccount(page: Page, user: { id: string; name: string }) {
  await page.goto(`${accountsPath}/${user.id}`);
  await expect(heading(page, user.name)).toBeVisible();
}

async function fillNewAccount(
  page: Page,
  { name, email }: { name: string; email: string },
) {
  await page.getByLabel("Nom", { exact: true }).fill(name);
  await page.getByLabel("Adresse e-mail").fill(email);
  await button(page, "Créer le compte").click();
}

async function addAccount(page: Page) {
  const person = invented();
  await page.goto(`${accountsPath}/new`);
  await fillNewAccount(page, person);
  const link = await readNewLink(page, appUrl);
  // « Compte créé. » animates in over this card's buttons: wait for it, then
  // clear the stack so the next tap cannot lose its pointerup to the moving
  // toast (docs/lessons-learned.md, L29).
  await expect(toast(page, "Compte créé.")).toBeVisible();
  await closeToasts(page);
  return { ...person, link };
}

async function choosePassword(page: Page, password: string) {
  await page.getByLabel("Nouveau mot de passe").fill(password);
  await button(page, "Enregistrer le mot de passe").click();
  await expectAddress(page, "/sign-in");
}

const row = (page: Page, email: string): Locator =>
  main(page).getByRole("listitem").filter({ hasText: email });

// The list reads one page at a time, so a test finds its account by searching
// for it, as an admin would. A search sent right after a full page load can be
// dropped while the streamed screen hydrates, leaving the unfiltered first
// page: the address must take the term before the row can be looked for
// (docs/lessons-learned.md, L13 and L52). A row that is still slow after the
// address took the term gets one longer wait, not another search (L38).
async function findAccount(page: Page, email: string) {
  const found = row(page, email);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const field = main(page)
      .getByPlaceholder("Nom ou adresse e-mail")
      .filter({ visible: true });
    await field.fill(email);
    // The field is the form's only control that submits: Enter is the search.
    await field.press("Enter");
    try {
      await expect
        .poll(() => new URL(page.url()).searchParams.get("q"), {
          timeout: 2_000,
        })
        .toBe(email);
    } catch (error) {
      if (attempt === 1) {
        throw error;
      }
      continue;
    }
    await expect(found).toBeVisible({ timeout: 15_000 });
    // The search's transition is over when its field accepts input again: a
    // row clicked during it can lose its navigation. Waiting on the row alone
    // is not enough (docs/lessons-learned.md, L52).
    await expect(
      main(page)
        .getByPlaceholder("Nom ou adresse e-mail")
        .filter({ visible: true }),
    ).toBeEnabled();
    return found;
  }
  throw new Error("the account search never took the term");
}

// The state filter is a select on a computer and a row of choices on a phone,
// as the boards draw them (docs/design/redesign/mock/Accounts.dc.html).
// The filters stream with the list: wait for the layout's own controls before
// asking which one it drew.
async function waitForAccountFilters(page: Page) {
  await expect
    .poll(async () => {
      const select = main(page).getByLabel("Statut").filter({ visible: true });
      if ((await select.count()) > 0) {
        return true;
      }
      return (
        (await main(page)
          .getByRole("navigation", { name: "Filtres des comptes" })
          .count()) > 0
      );
    })
    .toBe(true);
}

function phoneChoice(page: Page, group: "Rôle" | "Statut", name: string) {
  return main(page)
    .getByRole("group", { name: group })
    .getByRole("link", { name, exact: true })
    .filter({ visible: true });
}

const stateLabels = {
  active: "Actifs",
  deactivated: "Désactivés",
  all: "Tous",
} as const;

async function setAccountState(
  page: Page,
  state: "active" | "deactivated" | "all",
) {
  await waitForAccountFilters(page);
  const select = main(page).getByLabel("Statut").filter({ visible: true });
  if ((await select.count()) > 0) {
    await select.selectOption(state === "active" ? "" : state);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("state"))
      .toBe(state === "active" ? null : state);
    return;
  }
  await phoneChoice(page, "Statut", stateLabels[state]).click();
  // The same choice is a hidden field of the search form: wait for the page
  // that carries it, or the next search would submit the previous state.
  await expectAccountState(page, state);
}

async function expectAccountState(
  page: Page,
  state: "active" | "deactivated" | "all",
) {
  const select = main(page).getByLabel("Statut").filter({ visible: true });
  if ((await select.count()) > 0) {
    await expect(select).toHaveValue(state === "active" ? "" : state);
    return;
  }
  await expect(phoneChoice(page, "Statut", stateLabels[state])).toHaveAttribute(
    "aria-current",
    "page",
  );
}

const roleLabels = {
  all: "Tous",
  ADMIN: "Gestionnaires",
  COACH: "Coachs",
} as const;

// The role filter is the second select on a computer; on a phone it is the row
// of choices above the state row.
async function setAccountRole(page: Page, role: "all" | "ADMIN" | "COACH") {
  await waitForAccountFilters(page);
  const select = main(page).getByLabel("Rôle").filter({ visible: true });
  if ((await select.count()) > 0) {
    await select.selectOption(role === "all" ? "" : role);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("role"))
      .toBe(role === "all" ? null : role);
    return;
  }
  await phoneChoice(page, "Rôle", roleLabels[role]).click();
  // The role is a hidden field of the phone's search form too.
  await expectAccountRole(page, role);
}

async function expectAccountRole(page: Page, role: "all" | "ADMIN" | "COACH") {
  const select = main(page).getByLabel("Rôle").filter({ visible: true });
  if ((await select.count()) > 0) {
    await expect(select).toHaveValue(role === "all" ? "" : role);
    return;
  }
  await expect(phoneChoice(page, "Rôle", roleLabels[role])).toHaveAttribute(
    "aria-current",
    "page",
  );
}

test("an admin adds an account, shares its link, and the person activates it", async ({
  page,
  accounts,
  browser,
}) => {
  await signedInAdmin(page, accounts);
  const carriesToken = watchRequests(page);
  const person = invented();
  await openManage(page);
  await main(page)
    .getByRole("link", { name: /Comptes/ })
    .click();
  await main(page).getByRole("link", { name: "Ajouter un compte" }).click();
  await expect(heading(page, "Ajouter un compte")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Coach" })).toBeChecked();
  await expectNoSidewaysScroll(page);

  await fillNewAccount(page, {
    name: person.name,
    // Typed with capitals and spaces, stored without.
    email: `  ${person.email.toUpperCase()} `,
  });

  await expect(toast(page, "Compte créé.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Lien d’activation" }),
  ).toBeFocused();
  const link = await readNewLink(page, appUrl);
  await expectNoSidewaysScroll(page);

  await button(page, "Terminé").click();

  await expect(heading(page, person.name)).toBeVisible();
  await expect(onScreen(page, "En attente d’activation")).toBeVisible();
  await expect(toned(page, "En attente d’activation")).toHaveAttribute(
    "data-tone",
    "warning",
  );
  await expect(
    onScreen(page, /^Lien d’activation en attente, valable jusqu’au /),
  ).toBeVisible();
  expect(await linksShown(page)).toBe(0);
  await expectBrowserForgets(page, link);
  await expectNoSidewaysScroll(page);

  await main(page).getByRole("link", { name: "Retour aux comptes" }).click();
  await expect(await findAccount(page, person.email)).toContainText(
    "En attente d’activation",
  );
  await expectNoSidewaysScroll(page);

  const phone = await otherPhone(browser);
  await openLink(phone, link);
  await choosePassword(phone, lastPassword);
  await fillSignIn(phone, person.email, lastPassword);
  await expect(heading(phone, `Bonjour ${person.name}`)).toBeVisible();
  await phone.context().close();

  await page.reload();
  await expect(await findAccount(page, person.email)).toContainText("Actif");
  expect(carriesToken(link)).toBe(false);
});

// The search, the role and the state stay in the address, each screen with the
// controls its board draws (docs/design/redesign/mock/Accounts*.dc.html).
test("the search, role and state filters narrow the list and keep each other", async ({
  page,
  accounts,
}) => {
  const token = randomUUID().slice(0, 8);
  const coach = await accounts.newUser();
  const admin = await accounts.newUser({ role: "ADMIN" });
  const coachName = `Camille Coach ${token}`;
  const adminName = `Alex Gestion ${token}`;
  await accounts.client.user.update({
    where: { id: coach.id },
    data: { name: coachName, deactivatedAt: new Date() },
  });
  await accounts.client.user.update({
    where: { id: admin.id },
    data: { name: adminName },
  });

  await signedInAdmin(page, accounts);
  await page.goto(`${accountsPath}?q=${token}`);
  // Active accounts only: the deactivated coach is not read by default.
  await expect(row(page, admin.email)).toBeVisible();
  await expect(row(page, coach.email)).toHaveCount(0);

  await setAccountRole(page, "COACH");
  await expect(
    main(page).getByText("Aucun compte ne correspond à cette recherche."),
  ).toBeVisible();

  await setAccountRole(page, "all");
  await expect(row(page, admin.email)).toBeVisible();

  await setAccountState(page, "deactivated");
  await expect(row(page, coach.email)).toBeVisible();
  await expect(row(page, admin.email)).toHaveCount(0);
  // The last search and the chosen state are still in the address.
  const address = new URL(page.url());
  expect(address.searchParams.get("q")).toBe(token);
  expect(address.searchParams.get("state")).toBe("deactivated");
  await expectNoSidewaysScroll(page);
});

// A link that drops the filters changes the address without touching the form's
// own controls: they must follow it, or the next search re-applies what the
// list dropped (docs/lessons-learned.md, L52).
test("« Tout effacer » clears the search and the filters the form holds", async ({
  page,
  accounts,
}) => {
  await signedInAdmin(page, accounts);
  await page.goto(
    `${accountsPath}?q=${randomUUID().slice(0, 8)}&role=COACH&state=deactivated`,
  );
  await expect(
    main(page).getByText("Aucun compte ne correspond à cette recherche."),
  ).toBeVisible();

  await main(page).getByRole("link", { name: "Tout effacer" }).click();

  await expect(page).toHaveURL(accountsPath);
  await expect(
    main(page)
      .getByPlaceholder("Nom ou adresse e-mail")
      .filter({ visible: true }),
  ).toHaveValue("");
  await expectAccountRole(page, "all");
  await expectAccountState(page, "active");
  await expectNoSidewaysScroll(page);
});

// Next.js keeps the pages left behind, hidden and with their state. Without
// care, going back would show the link again.
test.describe("a new link is gone", () => {
  // What makes the other tests mean something: the checks see a link that is
  // there, and leaving a page does keep it in the document.
  test("only once the screen is left, which Next.js keeps", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    const { link } = await addAccount(page);
    expect(await linksShown(page)).toBe(1);
    expect(await browserHolds(page, link)).toBe(true);

    await homeLink(page).click();
    await expect(heading(page, /^Bonjour /)).toBeVisible();

    await expect(
      page.locator("h1", { hasText: "Ajouter un compte" }),
    ).toBeHidden();
    await expect(
      page.locator("h1", { hasText: "Ajouter un compte" }),
    ).toHaveCount(1);
  });

  test("after going to another page, and after Back", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    await openManage(page);
    await main(page)
      .getByRole("link", { name: /Comptes/ })
      .click();
    await main(page).getByRole("link", { name: "Ajouter un compte" }).click();
    await fillNewAccount(page, invented());
    const link = await readNewLink(page, appUrl);

    await homeLink(page).click();
    await expect(heading(page, /^Bonjour /)).toBeVisible();
    await expectBrowserForgets(page, link);

    await page.goBack();

    await expect(heading(page, "Ajouter un compte")).toBeVisible();
    await expect(page.getByLabel("Nom", { exact: true })).toHaveValue("");
    await expect(button(page, "Créer le compte")).toBeEnabled();
    await expectBrowserForgets(page, link);
    await page.goForward();
    await expect(heading(page, /^Bonjour /)).toBeVisible();
    await expectBrowserForgets(page, link);
  });

  test("from an account's page too", async ({ page, accounts }) => {
    await signedInAdmin(page, accounts);
    const coach = await accounts.newUser();
    await page.goto(accountsPath);
    await (await findAccount(page, coach.email)).getByRole("link").click();
    await button(page, "Créer un lien de réinitialisation").click();
    const link = await readNewLink(page, appUrl);

    await main(page).getByRole("link", { name: "Retour aux comptes" }).click();
    await expect(heading(page, "Comptes")).toBeVisible();
    await expectBrowserForgets(page, link);
    await page.goBack();

    await expect(heading(page, coach.name)).toBeVisible();
    await expect(
      button(page, "Créer un lien de réinitialisation"),
    ).toBeEnabled();
    await expectBrowserForgets(page, link);
  });

  test("when the answer arrives after the screen was left", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    const coach = await accounts.newUser();
    await openAccount(page, coach);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let answer = "";
    // Holds the server's answer, once the link exists, until the page is left.
    await page.route(`**${accountsPath}/${coach.id}`, async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      answer = await response.text();
      await held;
      await route.fulfill({ response, body: answer });
    });
    await button(page, "Créer un lien de réinitialisation").click();
    await expect.poll(() => answer.includes("/activate#")).toBe(true);

    await homeLink(page).click();
    await expect(heading(page, /^Bonjour /)).toBeVisible();
    const delivered = page.waitForEvent(
      "requestfinished",
      (request) => request.method() === "POST",
    );
    release();
    await delivered;

    await expect(
      toast(
        page,
        "Nouveau lien créé, mais il n’a pas été affiché. Créez-en un autre.",
      ),
    ).toBeVisible();
    await page.goBack();
    await expect(heading(page, coach.name)).toBeVisible();
    expect(await linksShown(page)).toBe(0);
    // The page is usable again, and asks before replacing that unseen link.
    await expect(
      button(page, "Créer un lien de réinitialisation"),
    ).toBeEnabled();
  });

  test("when the browser keeps the page for its Back button", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    const { link } = await addAccount(page);

    // Checked in the same task: the page may be frozen as soon as it returns.
    const left = await page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      );
      return document.querySelectorAll('[data-testid="new-link"]').length;
    });

    expect(left).toBe(0);
    expect(await browserHolds(page, link)).toBe(false);
  });

  test("but not when the admin only switches to another app", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    await addAccount(page);

    await page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("blur"));
    });

    expect(await linksShown(page)).toBe(1);
  });

  test("after signing out on a shared phone, even with Back", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    const carriesToken = watchRequests(page);
    const { link, email } = await addAccount(page);

    await signOut(page);
    await expectBrowserForgets(page, link);
    await page.goBack();

    await expect(page).toHaveURL("/sign-in");
    await expect(button(page, "Se connecter")).toBeVisible();
    await expectBrowserForgets(page, link);
    await expect(page.getByText(email)).toHaveCount(0);
    expect(carriesToken(link)).toBe(false);
  });
});

// The share menu and the clipboard belong to the phone. These tests replace
// them, to see what the page does with each answer.
test.describe("copying and sharing the link", () => {
  type Behaviour = "works" | "fails" | "cancelled" | "missing";

  async function replace(
    page: Page,
    {
      copy = "works",
      share = "works",
    }: { copy?: Behaviour; share?: Behaviour },
  ) {
    await page.addInitScript(
      (behaviours) => {
        const received: Record<string, string> = {};
        Object.assign(window, { received });
        const answer = (behaviour: string) => {
          if (behaviour === "fails") {
            return Promise.reject(new DOMException("no", "NotAllowedError"));
          }
          if (behaviour === "cancelled") {
            return Promise.reject(new DOMException("closed", "AbortError"));
          }
          return Promise.resolve();
        };
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value:
            behaviours.copy === "missing"
              ? undefined
              : {
                  writeText: (text: string) => {
                    received.copy = text;
                    return answer(behaviours.copy);
                  },
                },
        });
        Object.defineProperty(navigator, "share", {
          configurable: true,
          value:
            behaviours.share === "missing"
              ? undefined
              : (data: { url: string }) => {
                  received.share = data.url;
                  return answer(behaviours.share);
                },
        });
      },
      { copy, share },
    );
  }

  // Whether what the page handed to the phone is the link it shows.
  const handedOver = (page: Page, way: "copy" | "share") =>
    page.evaluate(
      (key) =>
        (window as unknown as { received: Record<string, string> }).received[
          key
        ] === document.querySelector('[data-testid="new-link"]')?.textContent,
      way,
    );

  const noToast = (page: Page, text: string) =>
    expect(toast(page, text)).toHaveCount(0);

  test("hands the link to the clipboard and to the share menu", async ({
    page,
    accounts,
  }) => {
    await replace(page, {});
    await signedInAdmin(page, accounts);
    await addAccount(page);

    await button(page, "Copier le lien").click();
    await expect(toast(page, copied)).toBeVisible();
    expect(await handedOver(page, "copy")).toBe(true);

    await button(page, "Partager le lien").click();
    await expect(toast(page, shared)).toBeVisible();
    expect(await handedOver(page, "share")).toBe(true);
    // Both buttons are big enough for a thumb.
    for (const name of ["Copier le lien", "Partager le lien"]) {
      const box = await button(page, name).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await expectNoSidewaysScroll(page);
  });

  test("offers copying only when there is no share menu", async ({
    page,
    accounts,
  }) => {
    await replace(page, { share: "missing" });
    await signedInAdmin(page, accounts);
    await addAccount(page);

    await expect(button(page, "Copier le lien")).toBeVisible();
    await expect(button(page, "Partager le lien")).toHaveCount(0);
  });

  for (const copy of ["fails", "missing"] as const) {
    test(`says to select the link when copying ${copy}`, async ({
      page,
      accounts,
    }) => {
      await replace(page, { copy });
      await signedInAdmin(page, accounts);
      await addAccount(page);

      await button(page, "Copier le lien").click();

      await expect(toast(page, copyFailed)).toBeVisible();
      await expect(main(page).getByRole("alert")).toHaveText(copyFailed);
      // One long press selects the whole link, to copy it by hand.
      expect(
        await page.evaluate(
          () =>
            getComputedStyle(
              document.querySelector('[data-testid="new-link"]') as Element,
            ).getPropertyValue("user-select") ||
            getComputedStyle(
              document.querySelector('[data-testid="new-link"]') as Element,
            ).getPropertyValue("-webkit-user-select"),
        ),
      ).toBe("all");
    });
  }

  test("says nothing when the share menu is closed", async ({
    page,
    accounts,
  }) => {
    await replace(page, { share: "cancelled" });
    await signedInAdmin(page, accounts);
    await addAccount(page);

    await button(page, "Partager le lien").click();
    // The copy toast comes after: by then a share toast would be there too.
    await button(page, "Copier le lien").click();

    await expect(toast(page, copied)).toBeVisible();
    await noToast(page, shared);
    await noToast(page, shareFailed);
  });

  test("says when sharing fails", async ({ page, accounts }) => {
    await replace(page, { share: "fails" });
    await signedInAdmin(page, accounts);
    await addAccount(page);

    await button(page, "Partager le lien").click();

    await expect(toast(page, shareFailed)).toBeVisible();
    await expect(main(page).getByRole("alert")).toHaveText(shareFailed);
  });

  test("copies to the real clipboard", async ({
    page,
    accounts,
    context,
    browserName,
  }) => {
    // Playwright can only let a test read the clipboard in Chromium.
    test.skip(browserName !== "chromium", "clipboard permissions");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await signedInAdmin(page, accounts);
    await addAccount(page);

    await button(page, "Copier le lien").click();

    await expect(toast(page, copied)).toBeVisible();
    expect(
      await page.evaluate(
        async () =>
          (await navigator.clipboard.readText()) ===
          document.querySelector('[data-testid="new-link"]')?.textContent,
      ),
    ).toBe(true);
  });
});

test("a new link replaces the earlier one, after asking", async ({
  page,
  accounts,
  browser,
}) => {
  await signedInAdmin(page, accounts);
  const { link: first, name, email } = await addAccount(page);
  await button(page, "Terminé").click();
  await expect(heading(page, name)).toBeVisible();

  await button(page, "Créer un lien d’activation").click();
  await expect(
    page.getByText("Le lien en attente ne fonctionnera plus."),
  ).toBeVisible();
  await button(page, "Annuler").click();
  expect(await linksShown(page)).toBe(0);
  await button(page, "Créer un lien d’activation").click();
  await button(page, "Créer le lien").click();
  const second = await readNewLink(page, appUrl);

  await expect(toast(page, "Nouveau lien créé.")).toBeVisible();
  const phone = await otherPhone(browser);
  await openLink(phone, first);
  await phone.getByLabel("Nouveau mot de passe").fill(lastPassword);
  await button(phone, "Enregistrer le mot de passe").click();
  await expect(heading(phone, "Lien non valable")).toBeVisible();
  await openLink(phone, second);
  await choosePassword(phone, lastPassword);
  await fillSignIn(phone, email, lastPassword);
  await expect(heading(phone, `Bonjour ${name}`)).toBeVisible();
  await phone.context().close();
});

test("a reset link changes nothing until used, then signs the coach out", async ({
  page,
  accounts,
  browser,
}) => {
  const coach = await accounts.newUser();
  const coachPhone = await otherPhone(browser);
  await signIn(coachPhone, coach);
  await signedInAdmin(page, accounts);
  await openAccount(page, coach);

  await button(page, "Créer un lien de réinitialisation").click();
  const link = await readNewLink(page, appUrl);
  await expect(
    onScreen(page, /^Lien de réinitialisation en attente/),
  ).toBeVisible();
  await expect(onScreen(page, "Actif", { exact: true })).toBeVisible();
  await expect(toned(page, "Actif")).toHaveAttribute("data-tone", "success");
  await coachPhone.reload();
  await expect(heading(coachPhone, `Bonjour ${coach.name}`)).toBeVisible();

  const otherDevice = await otherPhone(browser);
  await openLink(otherDevice, link);
  await choosePassword(otherDevice, lastPassword);

  await coachPhone.reload();
  await expect(coachPhone).toHaveURL("/sign-in");
  await fillSignIn(coachPhone, coach.email, coach.password);
  await expect(
    toast(coachPhone, "Adresse e-mail ou mot de passe incorrect."),
  ).toBeVisible();
  await coachPhone.goto("/sign-in");
  await fillSignIn(coachPhone, coach.email, lastPassword);
  await expect(heading(coachPhone, `Bonjour ${coach.name}`)).toBeVisible();
  await coachPhone.context().close();
  await otherDevice.context().close();
});

test("Accès follows the link card, whatever the height of Informations", async ({
  page,
  accounts,
}) => {
  await signedInAdmin(page, accounts);
  const coach = await accounts.newUser();
  await openAccount(page, coach);

  const link = main(page).getByRole("region", {
    name: "Lien pour le mot de passe",
  });
  const infoHeading = main(page).getByRole("heading", { name: "Informations" });
  const info = infoHeading.locator("xpath=ancestor::div[@data-slot='card'][1]");
  const accessHeading = main(page).getByRole("heading", { name: "Accès" });
  const access = main(page).getByRole("region", { name: "Accès" });

  // The on-screen order must match the DOM order, or a keyboard reaches the
  // access card before the form shown above it.
  const headings = await Promise.all([
    infoHeading.elementHandle(),
    accessHeading.elementHandle(),
  ]);
  expect(headings[0] && headings[1]).toBeTruthy();
  if (headings[0] && headings[1]) {
    expect(
      await infoHeading.evaluate(
        (info, access) =>
          Boolean(
            info.compareDocumentPosition(access) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        headings[1],
      ),
    ).toBe(true);
  }

  const linkBox = await link.boundingBox();
  const infoBox = await info.boundingBox();
  const accessBox = await access.boundingBox();
  expect(linkBox && infoBox && accessBox).toBeTruthy();
  if (!linkBox || !infoBox || !accessBox) {
    return;
  }

  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    // The form makes « Informations » taller than the link card: without the
    // shared column, « Accès » would start below the form and leave a hole.
    expect(infoBox.height).toBeGreaterThan(linkBox.height);
    expect(accessBox.y - (linkBox.y + linkBox.height)).toBeGreaterThanOrEqual(
      0,
    );
    expect(accessBox.y - (linkBox.y + linkBox.height)).toBeLessThan(32);
    expect(accessBox.x).toBeCloseTo(linkBox.x, 0);
  } else {
    // The phone keeps the order link, Informations, Accès.
    expect(linkBox.y).toBeLessThan(infoBox.y);
    expect(infoBox.y).toBeLessThan(accessBox.y);
  }
});

test("deactivating signs the coach out, and reactivating needs a new link", async ({
  page,
  accounts,
  browser,
}) => {
  const coach = await accounts.newUser();
  const coachPhone = await otherPhone(browser);
  await signIn(coachPhone, coach);
  await signedInAdmin(page, accounts);
  await openAccount(page, coach);

  await button(page, "Désactiver le compte").click();
  await expect(
    page.getByText(`${coach.name} ne pourra plus se connecter.`),
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
  await button(page, "Désactiver le compte").click();

  await expect(toast(page, "Compte désactivé.")).toBeVisible();
  await expect(onScreen(page, "Désactivé", { exact: true })).toBeVisible();
  await expect(toned(page, "Désactivé")).toHaveAttribute(
    "data-tone",
    "neutral",
  );
  await expect(
    main(page).getByRole("heading", { name: "Lien pour le mot de passe" }),
  ).toHaveCount(0);
  // Without a link section, the access section takes the first row; otherwise
  // a computer leaves a blank hole above it (#151 round 1).
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    const info = await main(page)
      .getByRole("heading", { name: "Informations" })
      .boundingBox();
    const access = await main(page)
      .getByRole("heading", { name: "Accès" })
      .boundingBox();
    expect(access?.y).toBeDefined();
    expect(Math.abs((access?.y ?? 0) - (info?.y ?? 0))).toBeLessThan(40);
  }
  await coachPhone.reload();
  await expect(coachPhone).toHaveURL("/sign-in");
  await fillSignIn(coachPhone, coach.email, coach.password);
  await expect(
    toast(coachPhone, "Adresse e-mail ou mot de passe incorrect."),
  ).toBeVisible();
  // The list shows the active accounts by default: the deactivated row leaves
  // it, and is read only when the status filter asks for it.
  await main(page).getByRole("link", { name: "Retour aux comptes" }).click();
  await expect(row(page, coach.email)).toHaveCount(0);
  await setAccountState(page, "deactivated");
  await expect(await findAccount(page, coach.email)).toContainText("Désactivé");

  // Reactivate it from the list, without losing the filter.
  await row(page, coach.email)
    .last()
    .getByRole("button", { name: `Actions pour le compte ${coach.name}` })
    .click();
  await page.getByRole("menuitem", { name: "Réactiver" }).click();
  await expect(
    toast(
      page,
      "Compte réactivé. Créez un lien pour que la personne choisisse un mot de passe.",
    ),
  ).toBeVisible();
  await expect(
    main(page).getByText("Aucun compte ne correspond à cette recherche."),
  ).toBeVisible();
  await expectAccountState(page, "deactivated");
  await setAccountState(page, "active");
  await (await findAccount(page, coach.email)).getByRole("link").click();

  // The list row shows the same status: wait for the account's own screen, so
  // a row link whose click was lost cannot pass for the detail page (L13).
  await expect(
    main(page)
      .getByRole("heading", { level: 1, name: coach.name })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    main(page)
      .getByRole("heading", { name: "Lien pour le mot de passe" })
      .filter({ visible: true }),
  ).toBeVisible();
  await coachPhone.goto("/sign-in");
  await fillSignIn(coachPhone, coach.email, coach.password);
  await expect(
    toast(coachPhone, "Adresse e-mail ou mot de passe incorrect."),
  ).toBeVisible();
  await expect(coachPhone).toHaveURL("/sign-in");

  await button(page, "Créer un lien d’activation").click();
  const link = await readNewLink(page, appUrl);
  await openLink(coachPhone, link);
  await choosePassword(coachPhone, lastPassword);
  await fillSignIn(coachPhone, coach.email, lastPassword);
  await expect(heading(coachPhone, `Bonjour ${coach.name}`)).toBeVisible();
  await coachPhone.context().close();
});

test.describe("a person's teams", () => {
  test("shows a coach's role and active teams, which wrap on a phone", async ({
    page,
    accounts,
  }) => {
    const token = randomUUID().slice(0, 8);
    const coach = await accounts.newUser();
    const coachName = `Noa Exemple ${token}`;
    await accounts.client.user.update({
      where: { id: coach.id },
      data: { name: coachName },
    });
    const active: { name: string }[] = [];
    for (const letter of ["A", "B", "C", "D", "E"]) {
      active.push(
        await accounts.newTeam({
          name: `Équipe ${letter} des poussines ${token}`,
          coachIds: [coach.id],
        }),
      );
    }
    const deactivated = await accounts.newTeam({
      name: `Équipe arrêtée ${token}`,
      coachIds: [coach.id],
    });
    await accounts.client.team.update({
      where: { id: deactivated.id },
      data: { deactivatedAt: new Date() },
    });

    await signedInAdmin(page, accounts);
    await page.goto(accountsPath);
    const listed = await findAccount(page, coach.email);
    await expect(listed.getByText(coachName, { exact: true })).toBeVisible();
    await expect(listed.getByText("Coach", { exact: true })).toBeVisible();
    for (const team of active) {
      await expect(listed.getByText(team.name, { exact: true })).toBeVisible();
    }
    await expect(listed.getByText(deactivated.name)).toHaveCount(0);
    await expectNoSidewaysScroll(page);

    await listed.getByRole("link").click();
    await expect(heading(page, coachName)).toBeVisible();
    // Teams are read-only here: they are linked from the team's own screen.
    await expect(main(page).getByRole("checkbox")).toHaveCount(0);
    const person = main(page)
      .locator("[data-person]")
      .filter({ hasText: coachName, visible: true });
    await expect(person.getByText("Coach", { exact: true })).toBeVisible();
    for (const team of active) {
      await expect(person.getByText(team.name, { exact: true })).toBeVisible();
    }
    await expect(person.getByText(deactivated.name)).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });
});

test.describe("editing an account", () => {
  const saved = "Compte enregistré.";
  const accessEnded =
    "Compte enregistré. Ses sessions ouvertes et ses liens en attente sont annulés.";

  test("a new name is saved, and the list shows it", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    const coach = await accounts.newUser();
    await page.goto(accountsPath);
    await (await findAccount(page, coach.email)).getByRole("link").click();
    const { name } = invented();

    await page.getByLabel("Nom", { exact: true }).fill(`  ${name} `);
    await button(page, "Enregistrer").click();

    await expect(toast(page, saved)).toBeVisible();
    await expect(heading(page, name)).toBeVisible();
    await expect(page.getByLabel("Nom", { exact: true })).toHaveValue(name);
    await main(page).getByRole("link", { name: "Retour aux comptes" }).click();
    await expect(await findAccount(page, coach.email)).toContainText(name);
  });

  test("a promotion cancels the pending link and signs the person out", async ({
    page,
    accounts,
    browser,
  }) => {
    const coach = await accounts.newUser();
    const coachPhone = await otherPhone(browser);
    await signIn(coachPhone, coach);
    await accounts.newLink(coach.id);
    await signedInAdmin(page, accounts);
    await openAccount(page, coach);

    await page.getByRole("radio", { name: "Gestionnaire" }).check();
    await button(page, "Enregistrer").click();

    await expect(toast(page, accessEnded)).toBeVisible();
    await expect(
      onScreen(page, /^Lien de réinitialisation en attente/),
    ).toHaveCount(0);
    await coachPhone.reload();
    await expect(coachPhone).toHaveURL("/sign-in");
    await coachPhone.context().close();
  });

  test("an email another account uses is refused", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    const coach = await accounts.newUser();
    const other = await accounts.newUser();
    await openAccount(page, coach);

    await page.getByLabel("Adresse e-mail").fill(other.email.toUpperCase());
    await button(page, "Enregistrer").click();

    const taken = "Un compte utilise déjà cette adresse e-mail.";
    await expect(toast(page, taken)).toBeVisible();
    await expect(onScreen(page, taken)).toBeVisible();
    await page.goto(`${accountsPath}/new`);
    await fillNewAccount(page, {
      name: "Autre Exemple",
      email: other.email.toUpperCase(),
    });
    await expect(toast(page, taken)).toBeVisible();
    expect(await linksShown(page)).toBe(0);
  });

  test("a form left open while the account changed saves nothing", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    const coach = await accounts.newUser();
    await openAccount(page, coach);
    // Another admin's change, after this form was loaded.
    await accounts.client.user.update({
      where: { id: coach.id },
      data: { name: "Nom Changé Ailleurs" },
    });

    await page.getByRole("radio", { name: "Gestionnaire" }).check();
    await button(page, "Enregistrer").click();

    const stale =
      "Ce compte a été modifié entre-temps. Vérifiez les informations, puis recommencez.";
    await expect(toast(page, stale)).toBeVisible();
    await expect(page.getByLabel("Nom", { exact: true })).toHaveValue(
      "Nom Changé Ailleurs",
    );
    await expect(page.getByRole("radio", { name: "Coach" })).toBeChecked();
    expect(
      await accounts.client.user.findUniqueOrThrow({
        where: { id: coach.id },
        select: { role: true },
      }),
    ).toEqual({ role: "COACH" });
  });

  test("incomplete details are explained before anything is sent", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    await page.goto(`${accountsPath}/new`);
    await expect(button(page, "Créer le compte")).toBeEnabled();

    await button(page, "Créer le compte").click();

    await expect(toast(page, "Saisissez un nom.")).toBeVisible();
    await expect(onScreen(page, "Saisissez un nom.")).toBeVisible();
    await expect(
      onScreen(page, "Saisissez une adresse e-mail valide."),
    ).toBeVisible();
  });

  test("a failed request gets a message, and can be tried again", async ({
    page,
    accounts,
  }) => {
    await signedInAdmin(page, accounts);
    const coach = await accounts.newUser();
    await openAccount(page, coach);
    await page.route(`**${accountsPath}/${coach.id}`, (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );

    await button(page, "Enregistrer").click();

    const failed = "L’opération a échoué. Réessayez.";
    await expect(toast(page, failed)).toBeVisible();
    await expect(button(page, "Enregistrer")).toBeEnabled();
  });
});

// An admin could have kept any link they made, for any account.
test.describe("removing an admin", () => {
  const warning =
    "Les liens en attente de tous les comptes seront aussi annulés.";
  const notice =
    "Les liens en attente de tous les comptes sont annulés : recréez ceux qui servent encore, et vérifiez la liste des comptes.";
  const hint =
    "Retirer le rôle de gestionnaire annule les liens en attente de tous les comptes.";

  async function otherAdminAndInvitation(page: Page, accounts: Accounts) {
    const other = await accounts.newUser({ role: "ADMIN" });
    await signedInAdmin(page, accounts);
    const invited = await accounts.newUser({ activated: false });
    const link = await accounts.newLink(invited.id);
    await openAccount(page, other);
    return { other, link };
  }

  async function expectRefused(browser: Browser, link: string) {
    const phone = await otherPhone(browser);
    await openLink(phone, link);
    await phone.getByLabel("Nouveau mot de passe").fill(lastPassword);
    await button(phone, "Enregistrer le mot de passe").click();
    await expect(heading(phone, "Lien non valable")).toBeVisible();
    await phone.context().close();
  }

  test("by deactivating them cancels every pending link, and says so", async ({
    page,
    accounts,
    browser,
  }) => {
    const { other, link } = await otherAdminAndInvitation(page, accounts);

    await button(page, "Désactiver le compte").click();
    const panel = page.locator("[data-slot='dialog-content']");
    await expect(panel.getByText(warning)).toContainText(other.name);
    await expectNoSidewaysScroll(page);
    await panel.getByRole("button", { name: "Désactiver le compte" }).click();

    await expect(toast(page, `Compte désactivé. ${notice}`)).toBeVisible();
    await expectNoSidewaysScroll(page);
    // Long to read, so it stays longer than other messages. The last button of
    // the page can still be reached meanwhile.
    await page.waitForTimeout(6000);
    await expect(toast(page, `Compte désactivé. ${notice}`)).toBeVisible();
    await button(page, "Réactiver le compte").click({ timeout: 5000 });
    await expect(
      onScreen(page, "En attente d’activation", { exact: true }),
    ).toBeVisible();
    // Reactivating brings no cancelled link back.
    await expectRefused(browser, link);
  });

  test("by changing their role does too", async ({
    page,
    accounts,
    browser,
  }) => {
    const { link } = await otherAdminAndInvitation(page, accounts);
    await expect(onScreen(page, hint)).toBeVisible();

    await page.getByRole("radio", { name: "Coach" }).check();
    await button(page, "Enregistrer").click();

    await expect(toast(page, `Compte enregistré. ${notice}`)).toBeVisible();
    await expect(onScreen(page, hint)).toHaveCount(0);
    await expectRefused(browser, link);
  });

  test("is not mentioned for a coach", async ({ page, accounts }) => {
    await signedInAdmin(page, accounts);
    await openAccount(page, await accounts.newUser());

    await expect(onScreen(page, hint)).toHaveCount(0);
    await button(page, "Désactiver le compte").click();

    const panel = page.locator("[data-slot='dialog-content']");
    await expect(
      panel.getByRole("button", { name: "Désactiver le compte" }),
    ).toBeVisible();
    await expect(panel.getByText(warning)).toHaveCount(0);
  });
});

test.describe("an admin who changes their own account", () => {
  const warning = /^Vous allez être déconnecté\./;

  // Another admin stays, so the change is allowed.
  async function twoAdmins(page: Page, accounts: Accounts) {
    await accounts.newUser({ role: "ADMIN" });
    const me = await signedInAdmin(page, accounts);
    await openAccount(page, me);
    await expect(heading(page, `${me.name} (vous)`)).toBeVisible();
    return me;
  }

  test("is asked before losing the admin role", async ({ page, accounts }) => {
    const me = await twoAdmins(page, accounts);

    await page.getByRole("radio", { name: "Coach" }).check();
    await button(page, "Enregistrer").click();
    const panel = page.locator("[data-slot='dialog-content']");
    await expect(panel.getByText(warning)).toBeVisible();
    await expect(panel.getByText(warning)).toContainText(
      "Les liens en attente de tous les comptes seront aussi annulés.",
    );
    await panel.getByRole("button", { name: "Annuler" }).click();
    await expect(panel).toBeHidden();
    const save = main(page).getByRole("button", { name: "Enregistrer" });
    await expect(save).toBeEnabled();
    await save.click();
    await panel.getByRole("button", { name: "Enregistrer" }).click();

    await expect(page).toHaveURL("/sign-in");
    await expect(
      toast(page, "Compte enregistré. Reconnectez-vous."),
    ).toBeVisible();
    await fillSignIn(page, me.email, me.password);
    // A sign-in is a full auth round-trip (request, session, page load): on a
    // loaded CI runner it can pass the default 5 s wait, as it did once here
    // while the next test's own sign-in took eight seconds.
    await expect(page).toHaveURL("/portal", { timeout: 15_000 });
    await openAccountMenu(page);
    await expect(
      accountDialog(page).getByRole("link", { name: "Gestion du club" }),
    ).toHaveCount(0);
  });

  test("is asked before deactivating it", async ({ page, accounts }) => {
    const me = await twoAdmins(page, accounts);

    await button(page, "Désactiver le compte").click();
    const panel = page.locator("[data-slot='dialog-content']");
    const ownWarning = panel.getByText(
      /^Vous serez déconnecté et vous perdrez l’accès\./,
    );
    await expect(ownWarning).toBeVisible();
    await expect(ownWarning).toContainText(
      "Les liens en attente de tous les comptes seront aussi annulés.",
    );
    await panel.getByRole("button", { name: "Désactiver le compte" }).click();

    await expect(page).toHaveURL("/sign-in");
    await expect(toast(page, "Votre compte est désactivé.")).toBeVisible();
    await fillSignIn(page, me.email, me.password);
    await expect(
      toast(page, "Adresse e-mail ou mot de passe incorrect."),
    ).toBeVisible();
  });

  test("saves a new name without being signed out", async ({
    page,
    accounts,
  }) => {
    await twoAdmins(page, accounts);

    await page.getByLabel("Nom", { exact: true }).fill("Alex Exemple");
    await button(page, "Enregistrer").click();

    await expect(toast(page, "Compte enregistré.")).toBeVisible();
    await expect(heading(page, "Alex Exemple (vous)")).toBeVisible();
  });
});

test.describe("an admin who loses access with a page open", () => {
  async function pageOfAnotherAccount(page: Page, accounts: Accounts) {
    const admin = await signedInAdmin(page, accounts);
    const coach = await accounts.newUser();
    await openAccount(page, coach);
    return { admin, coach };
  }
  const untouched = (accounts: Accounts, coach: TestUser) =>
    accounts.client.activationToken.count({
      where: { userId: coach.id, usedAt: null },
    });

  test("because they were demoted", async ({ page, accounts }) => {
    const { admin, coach } = await pageOfAnotherAccount(page, accounts);
    await accounts.client.user.update({
      where: { id: admin.id },
      data: { role: "COACH" },
    });

    await button(page, "Créer un lien de réinitialisation").click();

    await expect(page).toHaveURL("/portal");
    await expect(
      toast(page, "Vous n’avez plus accès à la gestion."),
    ).toBeVisible();
    expect(await untouched(accounts, coach)).toBe(0);
  });

  test("because their session ended", async ({ page, accounts }) => {
    const { admin, coach } = await pageOfAnotherAccount(page, accounts);
    await accounts.client.session.deleteMany({ where: { userId: admin.id } });

    await button(page, "Créer un lien de réinitialisation").click();

    await expect(page).toHaveURL("/sign-in");
    await expect(
      toast(page, "Votre session a pris fin. Reconnectez-vous."),
    ).toBeVisible();
    expect(await untouched(accounts, coach)).toBe(0);
  });
});

// A Server Action is an address anyone can send a request to. This takes a real
// one from an admin's browser and sends it again with other cookies.
test("an admin's request, sent again by a coach or a visitor, does nothing", async ({
  page,
  accounts,
  browser,
  playwright,
}) => {
  const coach = await accounts.newUser();
  const target = await accounts.newUser();
  await signedInAdmin(page, accounts);
  await openAccount(page, target);
  const sent = page.waitForRequest((request) => request.method() === "POST");
  await button(page, "Créer un lien de réinitialisation").click();
  const request = await sent;
  await expect.poll(() => linksShown(page)).toBe(1);
  const headers = await request.allHeaders();
  const replayHeaders = Object.fromEntries(
    ["accept", "content-type", "next-action", "next-router-state-tree"].flatMap(
      (name) => (headers[name] ? [[name, headers[name]]] : []),
    ),
  );
  expect(replayHeaders["next-action"]).toBeTruthy();
  const replay = async (client: Page["request"]) => {
    const response = await client.post(request.url(), {
      headers: { ...replayHeaders, origin: appUrl },
      data: request.postData() ?? "",
    });
    return response.text();
  };
  const links = () =>
    accounts.client.activationToken.findMany({
      where: { userId: target.id },
      select: { id: true },
    });
  const before = await links();

  const coachPhone = await otherPhone(browser);
  await signIn(coachPhone, coach);
  const asCoach = await replay(coachPhone.request);
  const visitor = await playwright.request.newContext();
  const asVisitor = await replay(visitor);

  expect(asCoach.includes('"status":"forbidden"')).toBe(true);
  expect(asVisitor.includes('"status":"signed-out"')).toBe(true);
  for (const body of [asCoach, asVisitor]) {
    expect(body.includes("/activate#")).toBe(false);
  }
  expect(await links()).toEqual(before);
  // The same request does work with the admin's cookie.
  expect((await replay(page.request)).includes('"status":"issued"')).toBe(true);
  expect(await links()).not.toEqual(before);
  await visitor.dispose();
  await coachPhone.context().close();
});

test("long names and emails fit a narrow phone", async ({ page, accounts }) => {
  await signedInAdmin(page, accounts);
  const person = {
    name: `${"Anne-Charlotte".repeat(6)}`.slice(0, 100),
    email: `${"a".repeat(60)}-${randomUUID()}@example.com`.slice(-90),
  };
  await page.goto(`${accountsPath}/new`);
  await fillNewAccount(page, person);
  await readNewLink(page, appUrl);
  await expectNoSidewaysScroll(page);
  await button(page, "Terminé").click();
  await expect(heading(page, person.name)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await button(page, "Désactiver le compte").click();
  await expectNoSidewaysScroll(page);
  await button(page, "Garder").click();
  await main(page).getByRole("link", { name: "Retour aux comptes" }).click();
  await expect(await findAccount(page, person.email)).toBeVisible();
  await expectNoSidewaysScroll(page);
});

// Next.js keeps the earlier forms in the document: fields must not share ids
// with them, or a label would name a field nobody can see.
test("a label still reaches its field after moving between account forms", async ({
  page,
  accounts,
}) => {
  await signedInAdmin(page, accounts);
  const coach = await accounts.newUser();
  await page.goto(accountsPath);
  await main(page).getByRole("link", { name: "Ajouter un compte" }).click();
  await expect(heading(page, "Ajouter un compte")).toBeVisible();
  await main(page).getByRole("link", { name: "Retour aux comptes" }).click();
  await (await findAccount(page, coach.email)).getByRole("link").click();
  await expect(heading(page, coach.name)).toBeVisible();

  for (const [label, field] of [
    ["Nom", "name"],
    ["Adresse e-mail", "email"],
  ] as const) {
    const input = page
      .locator(`input[name="${field}"]`)
      .filter({ visible: true });
    await main(page)
      .locator("label")
      .filter({ hasText: new RegExp(`^${label}$`), visible: true })
      .click();
    await expect(input).toBeFocused();
    await expect(input).toHaveAccessibleName(label);
  }
  await expect(
    page.getByRole("radio", { name: "Coach" }),
  ).toHaveAccessibleDescription("Réserve des costumes.");
});

// The tap that opens the question must not also confirm it: the sheet's action
// stays unavailable for a moment after it opens.
test("a tap that opens the question cannot also confirm it", async ({
  page,
  accounts,
}) => {
  await signedInAdmin(page, accounts);
  const waiting = await accounts.newUser({ activated: false });
  await openAccount(page, waiting);

  // Only a POST to this account would deactivate it.
  const posts: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().includes(`/portal/manage/accounts/${waiting.id}`)
    ) {
      posts.push(request.url());
    }
  });

  // Hold the sheet's arming timer: the action stays disabled until this test
  // advances the fake clock past it, however slow the machine is.
  const frozenAt = Date.now();
  await page.clock.install({ time: new Date(frozenAt) });
  await page.clock.pauseAt(new Date(frozenAt + 60_000));

  await button(page, "Désactiver le compte").click();
  const panel = page.locator("[data-slot='dialog-content']");
  const confirm = panel.getByRole("button", { name: "Désactiver le compte" });
  await expect(confirm).toBeDisabled();
  const box = await confirm.boundingBox();
  expect(box).not.toBeNull();
  // A finger's second tap lands where the action now sits.
  await page.mouse.dblclick(
    (box?.x ?? 0) + (box?.width ?? 0) / 2,
    (box?.y ?? 0) + (box?.height ?? 0) / 2,
  );

  // Still unarmed: the clock has not moved.
  await expect(confirm).toBeDisabled();
  expect(posts).toHaveLength(0);
  await page.clock.fastForward(500);
  // The rest of the test runs on a live clock: the toast and the dialog's exit
  // use timers and frames.
  await page.clock.resume();

  await expect(confirm).toBeEnabled();
  expect(posts).toHaveLength(0);
  expect(
    (
      await accounts.client.user.findUniqueOrThrow({
        where: { id: waiting.id },
      })
    ).deactivatedAt,
  ).toBeNull();

  // Armed, the same action works.
  await confirm.click();
  await expect(toast(page, "Compte désactivé.")).toBeVisible();
});
