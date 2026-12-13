// `pnpm guide:pdf`: the user guide as a PDF, for the club to send before the
// booking window opens. An admin's account prints both parts of the guide.
// Run it after `pnpm guide:screenshots`: this run builds the app again, with the
// new images. The PDF is written outside the repository's tracked files.
import { resolve } from "node:path";
import { expect, signIn, test } from "../e2e/support/test.ts";

const pdfPath = resolve("guide-output/guide-etoile-gym.pdf");

// Printed from a desktop page: the steps sit beside their screenshots.
test.use({
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
});

test("the user guide as a PDF", async ({ page, accounts }) => {
  await signIn(page, await accounts.newUser({ role: "ADMIN" }));
  await page.goto("/portal/guide");
  await expect(
    page.getByRole("heading", { level: 1, name: "Guide d’utilisation" }),
  ).toBeVisible();

  // The screenshots load lazily: bring each one into view until it has loaded.
  const images = page.getByRole("main").locator("img");
  await expect(images).toHaveCount(8);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => element.naturalWidth),
      )
      .toBeGreaterThan(0);
  }

  await page.pdf({
    path: pdfPath,
    format: "A4",
    margin: { top: "15mm", bottom: "15mm", left: "15mm", right: "15mm" },
    printBackground: true,
    // Four steps of an audience on one A4 page, the text still readable.
    scale: 0.85,
  });
});
