import { defineConfig, devices } from "@playwright/test";

// Not the `pnpm dev` port, so a running dev server is never tested by mistake.
const port = 3100;
const baseURL = `http://localhost:${port}`;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: isCI,
  reporter: isCI ? [["list"], ["github"]] : "list",
  // Reports and traces stay local: CI artifacts of a public repository are public.
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      // Most coaches use a phone.
      name: "phone",
      use: { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } },
    },
  ],
  webServer: {
    // Always the production build. CI builds in an earlier step.
    command: `${isCI ? "" : "pnpm build && "}pnpm start --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
