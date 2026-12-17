import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { e2eAppUrl } from "./e2e/support/app-url.ts";
import { parseE2eEnv, parseTestStorageEnv } from "./src/lib/core/env.ts";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

// Not the `pnpm dev` port, so a running dev server is never tested by mistake.
const baseURL = e2eAppUrl();
const port = new URL(baseURL).port;
const isCI = Boolean(process.env.CI);
const { E2E_DATABASE_URL } = parseE2eEnv(process.env);
const { TEST_STORAGE_BUCKET } = parseTestStorageEnv(process.env);

export default defineConfig({
  testDir: "./e2e",
  // One at a time: the tests share one database, and removing an admin cancels
  // the pending links of every account, including those another test would be
  // using (docs/DECISIONS.md, 027).
  workers: 1,
  // A full flow here takes many server round-trips (sign-ins, saves, a large
  // photo): on a loaded CI runner a 17 s flow has run past the 30 s default, on
  // two different files (docs/lessons-learned.md, L38). A real hang still fails.
  timeout: 60_000,
  forbidOnly: isCI,
  reporter: isCI ? [["list"], ["github"]] : "list",
  // Reports and traces stay local: CI artifacts of a public repository are public.
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      // Most coaches use a phone: this is the narrowest screen supported.
      name: "phone",
      use: { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } },
    },
    // WebKit, the engine of Safari: it treats cookies differently.
    { name: "iphone", use: { ...devices["iPhone 15"] } },
  ],
  webServer: {
    // The database is prepared first, then always the production build. CI
    // builds in an earlier step.
    command: `node e2e/prepare-database.ts && ${isCI ? "" : "pnpm build && "}pnpm start --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    // These win over .env, so the tested app never touches the development data.
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      BETTER_AUTH_URL: baseURL,
      STORAGE_BUCKET: TEST_STORAGE_BUCKET,
      // The end-to-end build is made with no DSN, so the app it serves can
      // never report anything to Sentry (docs/DECISIONS.md, 073).
      NEXT_PUBLIC_SENTRY_DSN: "",
    },
  },
});
