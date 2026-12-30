// The phone's filter sheet: its button counts what the draft would show, it
// keeps the filters the list has when it is closed without applying, and the
// applied filters stay in the address (docs/design/redesign/README.md,
// Catalogue and Filters).
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { startingCategoryIds } from "../src/lib/catalogue/categories.ts";
import { startingColourIds } from "../src/lib/catalogue/colors.ts";
import {
  type Accounts,
  closeToasts,
  expect,
  expectNoSidewaysScroll,
  signIn,
  test,
} from "./support/test.ts";

const phone = { width: 390, height: 844 };
const main = (page: Page) => page.getByRole("main");
const sheet = (page: Page) => page.locator("[data-slot='dialog-content']");

async function createModels(accounts: Accounts, token: string) {
  for (let index = 1; index <= 5; index += 1) {
    const model = await accounts.client.articleModel.create({
      data: {
        name: `Filtre ${String(index).padStart(2, "0")} ${token}`,
        // Two in-stock models are Hauts, one is Bas; the two sold-out models
        // are Hauts too, so they never count.
        categoryId:
          index === 3 ? startingCategoryIds.BOTTOM : startingCategoryIds.TOP,
      },
    });
    await accounts.client.variant.create({
      data: {
        articleModelId: model.id,
        sizeType: "AGE",
        sizeValue: "7",
        sortOrder: 0,
        totalQty: 2,
        availableQty: index <= 3 ? 2 : 0,
      },
    });
  }
}

test("the filter sheet counts its result, drops availability and discards a closed draft", async ({
  page,
  accounts,
}) => {
  await page.setViewportSize(phone);
  const token = randomUUID().slice(0, 8);
  await createModels(accounts, token);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await closeToasts(page);

  await page.goto(`/portal/catalogue?q=${token}`);
  await expect(
    main(page).getByText("3 articles", { exact: true }),
  ).toBeVisible();
  // An old address that carries `availability` is ignored without an error:
  // the list and its count are unchanged, with no active filter.
  await page.goto(`/portal/catalogue?q=${token}&availability=sold-out`);
  await expect(
    main(page).getByText("3 articles", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Filtres", exact: true }),
  ).toBeVisible();
  await expect(main(page).getByText("Épuisé", { exact: true })).toHaveCount(0);

  const filters = page.getByRole("button", { name: "Filtres", exact: true });
  await expect(filters).toBeVisible();

  // The sheet has no availability control; its button names how many articles
  // the draft would show.
  await filters.click();
  await expect(sheet(page)).toBeVisible();
  await expect(
    sheet(page).getByText("Disponibilité", { exact: true }),
  ).toHaveCount(0);
  await expect(
    sheet(page).getByRole("button", { name: "Épuisés", exact: true }),
  ).toHaveCount(0);
  await expect(
    sheet(page).getByRole("button", { name: "Disponibles", exact: true }),
  ).toHaveCount(0);
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir les 3 articles",
      exact: true,
    }),
  ).toBeVisible();
  await sheet(page).getByText("7 ans", { exact: true }).click();
  await sheet(page)
    .getByRole("button", { name: "Toutes les tailles", exact: true })
    .click();
  await sheet(page).getByRole("button", { name: "Hauts", exact: true }).click();
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir les 2 articles",
      exact: true,
    }),
  ).toBeVisible();

  // « Effacer » clears every draft filter, and the count follows.
  await sheet(page)
    .getByRole("button", { name: "Effacer", exact: true })
    .click();
  await expect(
    sheet(page).getByRole("button", {
      name: "Toutes les catégories",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    sheet(page).getByRole("button", {
      name: "Toutes les tailles",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir les 3 articles",
      exact: true,
    }),
  ).toBeVisible();

  // Closing without applying keeps the list and its address, and the next
  // opening starts again from them.
  await sheet(page).getByText("7 ans", { exact: true }).click();
  await sheet(page).getByRole("button", { name: "Fermer" }).click();
  await expect(sheet(page)).toBeHidden();
  expect(new URL(page.url()).searchParams.get("size")).toBeNull();
  await expect(
    main(page).getByText("3 articles", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Filtres", exact: true }),
  ).toBeVisible();

  await filters.click();
  await expect(
    sheet(page).getByRole("button", { name: "Toutes les tailles" }),
  ).toHaveAttribute("aria-pressed", "true");

  // Applying writes the filters in the address, starts again at the first
  // page, and the button now counts them.
  await sheet(page).getByText("7 ans", { exact: true }).click();
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir les 3 articles",
      exact: true,
    }),
  ).toBeVisible();
  await sheet(page)
    .getByRole("button", { name: "Voir les 3 articles", exact: true })
    .click();
  await expect(sheet(page)).toBeHidden();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("size"))
    .toBe("7");
  await expect(
    page.getByRole("button", { name: "Filtres, 1 actif", exact: true }),
  ).toBeVisible();

  // A second filter adds to the first, and both stay in the address without
  // any availability parameter. The count is only the matching in-stock ones.
  await page
    .getByRole("button", { name: "Filtres, 1 actif", exact: true })
    .click();
  await sheet(page).getByRole("button", { name: "Bas", exact: true }).click();
  await expect(
    sheet(page).getByRole("button", {
      name: "Voir l’article",
      exact: true,
    }),
  ).toBeVisible();
  await sheet(page)
    .getByRole("button", { name: "Voir l’article", exact: true })
    .click();
  await expect(sheet(page)).toBeHidden();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("category"))
    .toBe(startingCategoryIds.BOTTOM);
  expect(new URL(page.url()).searchParams.get("availability")).toBeNull();
  await expect(
    main(page).getByText("1 article", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Filtres, 2 actifs", exact: true }),
  ).toBeVisible();
});

// One article per size, red, pink or blue (docs/DECISIONS.md, 084).
async function createSizedModels(accounts: Accounts, token: string) {
  for (const [name, sizeValue, colour] of [
    ["Huit", "8", "RED"],
    ["Dix", "10", "PINK"],
    ["Douze", "12", "BLUE"],
  ] as const) {
    const model = await accounts.client.articleModel.create({
      data: {
        name: `${name} ${token}`,
        categoryId: startingCategoryIds.TOP,
        colours: { create: [{ colourId: startingColourIds[colour] }] },
      },
    });
    await accounts.client.variant.create({
      data: {
        articleModelId: model.id,
        sizeType: "AGE",
        sizeValue,
        sortOrder: 0,
        totalQty: 2,
        availableQty: 2,
      },
    });
  }
}

for (const viewport of [phone, { width: 1280, height: 800 }]) {
  test(`several sizes and colours are chosen with the keyboard and kept at ${viewport.width} px`, async ({
    page,
    accounts,
  }) => {
    const narrow = viewport.width < 1024;
    await page.setViewportSize(viewport);
    const token = randomUUID().slice(0, 8);
    await createSizedModels(accounts, token);
    await signIn(page, await accounts.newUser({ role: "COACH" }));
    await closeToasts(page);
    await page.goto(`/portal/catalogue?q=${token}`);

    const controls = narrow
      ? sheet(page)
      : page.locator("[data-slot='catalogue-filters']");
    const box = (name: string) =>
      controls.getByRole("checkbox", { name, exact: true });
    const openControls = async () => {
      if (narrow) {
        await page.getByRole("button", { name: /^Filtres/ }).click();
        await expect(sheet(page)).toBeVisible();
      } else {
        // The « Toutes les … » shortcuts are dead before hydration.
        await expect(
          controls.getByRole("button", {
            name: "Toutes les tailles",
            exact: true,
          }),
        ).toBeEnabled();
      }
    };
    const apply = async () => {
      await controls
        .getByRole("button", { name: /^(Filtrer|Voir|Aucun article)/ })
        .press("Enter");
    };
    const expectChosen = (sizes: string[], colours: number) =>
      expect
        .poll(() => {
          const { searchParams } = new URL(page.url());
          return {
            sizes: searchParams.getAll("size"),
            colours: searchParams.getAll("color").length,
          };
        })
        .toEqual({ sizes, colours });
    // The list's own line: the basket bar also names a number of articles.
    const count = (text: string) =>
      expect(
        main(page).locator("p[aria-live]").filter({ visible: true }),
      ).toHaveText(text);

    await count("3 articles");
    await openControls();
    // Chosen out of order: the address follows the filter's order.
    for (const name of ["10 ans", "8 ans", "Rouge", "Rose"]) {
      await box(name).press("Space");
      await expect(box(name)).toBeChecked();
    }
    if (narrow) {
      await expect(
        controls.getByRole("button", { name: "Voir les 2 articles" }),
      ).toBeVisible();
    }
    await expectNoSidewaysScroll(page);
    await apply();
    await expectChosen(["8", "10"], 2);
    await count("2 articles");
    if (narrow) {
      await expect(
        page.getByRole("button", { name: "Filtres, 2 actifs", exact: true }),
      ).toBeVisible();
    }
    // Several values are not named on a card.
    await expect(
      main(page).getByText("2 disponibles", { exact: true }),
    ).toHaveCount(2);

    // A reload and a search keep every value.
    await page.reload();
    await count("2 articles");
    await page.getByLabel("Nom de l’article").press("Enter");
    await expectChosen(["8", "10"], 2);

    // So does the way back from an article.
    await main(page)
      .getByRole("link")
      .filter({ hasText: `Huit ${token}` })
      .click();
    await main(page)
      .getByRole("link", { name: "Catalogue" })
      .filter({ visible: true })
      .click();
    await expectChosen(["8", "10"], 2);
    await count("2 articles");

    // Removing a value updates the list, and « Toutes les couleurs » clears
    // the colours alone.
    await openControls();
    await box("8 ans").press("Space");
    await apply();
    await expectChosen(["10"], 2);
    await count("1 article");
    await expect(main(page).getByText("2 disponibles en 10 ans")).toBeVisible();
    await openControls();
    await controls
      .getByRole("button", { name: "Toutes les couleurs", exact: true })
      .press("Enter");
    await apply();
    await expectChosen(["10"], 0);

    // A value no longer offered leaves the others.
    await page.goto(`/portal/catalogue?q=${token}&size=99&size=8&size=12`);
    await count("2 articles");
    await openControls();
    await expect(box("8 ans")).toBeChecked();
    await expect(box("12 ans")).toBeChecked();
  });
}

test("the column's « Toutes les … » shortcuts wait for hydration", async ({
  page,
  accounts,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "WebKit does not show the streamed column while the scripts are held",
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await closeToasts(page);
  // Hold the page's scripts: what shows is the server's render.
  const scripts = Promise.withResolvers<void>();
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.goto("/portal/catalogue?size=8&size=10", { waitUntil: "commit" });

  const shortcuts = ["Toutes les tailles", "Toutes les couleurs"].map((name) =>
    page
      .locator("[data-slot='catalogue-filters']")
      .getByRole("button", { name, exact: true }),
  );
  for (const shortcut of shortcuts) {
    await expect(shortcut).toBeDisabled();
  }
  scripts.resolve();
  for (const shortcut of shortcuts) {
    await expect(shortcut).toBeEnabled();
  }
});

test("the column keeps what was chosen before hydration", async ({
  page,
  accounts,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "WebKit does not show the streamed column while the scripts are held",
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = randomUUID().slice(0, 8);
  await createSizedModels(accounts, token);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await closeToasts(page);
  // Hold the page's scripts: what shows is the server's render.
  const scripts = Promise.withResolvers<void>();
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await scripts.promise;
    await route.continue();
  });
  const address = `/portal/catalogue?q=${token}&size=8`;
  await page.goto(address, { waitUntil: "commit" });

  const column = page.locator("[data-slot='catalogue-filters']");
  const shortcut = column.getByRole("button", {
    name: "Toutes les tailles",
    exact: true,
  });
  const radio = (name: string) =>
    column.getByRole("radio", { name, exact: true });
  const box = (name: string) =>
    column.getByRole("checkbox", { name, exact: true });
  // Every control sits under its chip: the label's words are what is clicked.
  const choose = (name: string) =>
    column.getByText(name, { exact: true }).click();
  const expectControls = async (expected: {
    category: string;
    checked: string[];
    unchecked: string[];
  }) => {
    await expect(radio(expected.category)).toBeChecked();
    for (const name of expected.checked) {
      await expect(box(name)).toBeChecked();
    }
    for (const name of expected.unchecked) {
      await expect(box(name)).not.toBeChecked();
    }
  };
  const chosen = {
    category: "Hauts",
    checked: ["10 ans", "Rose"],
    unchecked: ["8 ans"],
  };

  await expect(shortcut).toBeDisabled();
  // A new category, a size and a colour ticked, the address's size unticked.
  for (const name of ["Hauts", "8 ans", "10 ans", "Rose"]) {
    await choose(name);
  }
  await expectControls(chosen);

  scripts.resolve();
  await expect(shortcut).toBeEnabled();
  await expectControls(chosen);
  await expect(shortcut).toHaveAttribute("aria-pressed", "false");

  await column.getByRole("button", { name: "Filtrer" }).click();
  await expect
    .poll(() => {
      const { searchParams } = new URL(page.url());
      return {
        category: searchParams.get("category"),
        sizes: searchParams.getAll("size"),
        colours: searchParams.getAll("color"),
      };
    })
    .toEqual({
      category: startingCategoryIds.TOP,
      sizes: ["10"],
      colours: [startingColourIds.PINK],
    });
  await expectControls(chosen);

  // The controls still follow the address.
  await column.getByRole("link", { name: "Tout effacer" }).click();
  await expectControls({
    category: "Toutes les catégories",
    checked: [],
    unchecked: ["8 ans", "10 ans", "Rose"],
  });
  await page.goBack();
  await expectControls(chosen);
});

test("a Back that loads the page again shows no tick from the last visit", async ({
  page,
  accounts,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "WebKit does not show the streamed column while the scripts are held",
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  const token = randomUUID().slice(0, 8);
  await createSizedModels(accounts, token);
  await signIn(page, await accounts.newUser({ role: "COACH" }));
  await closeToasts(page);
  const scripts = Promise.withResolvers<void>();
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.goto(`/portal/catalogue?q=${token}`, { waitUntil: "commit" });

  const column = page.locator("[data-slot='catalogue-filters']");
  const shortcut = column.getByRole("button", {
    name: "Toutes les tailles",
    exact: true,
  });
  const size = column.getByRole("checkbox", { name: "8 ans", exact: true });

  // Before hydration « Filtrer » is the browser's own GET: a new document.
  await expect(shortcut).toBeDisabled();
  await column.getByText("8 ans", { exact: true }).click();
  await expect(size).toBeChecked();
  await column.getByRole("button", { name: "Filtrer" }).click();
  await expect(page).toHaveURL(/[?&]size=8(&|$)/);
  scripts.resolve();
  await expect(shortcut).toBeEnabled();

  await page.goBack();
  await expect(page).not.toHaveURL(/[?&]size=/);
  await expect(shortcut).toBeEnabled();
  await expect(size).not.toBeChecked();
  await expect(shortcut).toHaveAttribute("aria-pressed", "true");
});
