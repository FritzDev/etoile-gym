// `pnpm measure:visit` (measure/): the same server and emptied end-to-end
// database as `pnpm test:e2e`, with the app reaching the database through a
// proxy that counts its queries (docs/DEPLOYMENT.md, "Measuring a visit").
import { defineConfig } from "@playwright/test";
import { databaseProxy } from "./measure/database-proxy.ts";
import e2e from "./playwright.config.ts";

const { webServer } = e2e;
if (!webServer || Array.isArray(webServer)) {
  throw new Error("The end-to-end configuration must have one web server.");
}

export default defineConfig({
  ...e2e,
  testDir: "./measure",
  testMatch: "*.spec.ts",
  reporter: "list",
  timeout: 600_000,
  projects: [{ name: "measure" }],
  webServer: {
    ...webServer,
    env: { ...webServer.env, DATABASE_URL: databaseProxy().proxiedUrl },
  },
});
