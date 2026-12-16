// `pnpm guide:screenshots` and `pnpm guide:pdf` (guide/): the same server and
// emptied end-to-end database as `pnpm test:e2e`, with the guide's phone.
import { defineConfig } from "@playwright/test";
import { phone } from "./guide/phone.ts";
import e2e from "./playwright.config.ts";

export default defineConfig({
  ...e2e,
  testDir: "./guide",
  reporter: "list",
  projects: [
    {
      name: "guide",
      // Chromium writes date fields in its own language, not the page's, and
      // only the full browser, not the headless shell, takes it from --lang.
      use: {
        ...e2e.use,
        ...phone,
        channel: "chromium",
        launchOptions: { args: ["--lang=fr-FR"] },
      },
    },
  ],
});
