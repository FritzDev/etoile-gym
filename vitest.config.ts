import { configDefaults, defineConfig } from "vitest/config";

const integrationTests = "src/**/*.integration.test.ts";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.{ts,tsx}", "measure/**/*.test.ts"],
          exclude: [...configDefaults.exclude, integrationTests],
        },
      },
      {
        // Runs against a real PostgreSQL: see tests/integration/.
        extends: true,
        test: {
          name: "integration",
          include: [integrationTests],
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          // The files share one database.
          fileParallelism: false,
        },
      },
    ],
    coverage: {
      provider: "v8",
      // Business logic and Server Actions. Listed files count even if no test loads them.
      include: [
        "src/lib/**/*.{ts,tsx}",
        "src/**/actions.ts",
        "src/**/*.actions.ts",
      ],
      // Test files do not count towards the threshold.
      exclude: ["src/**/*.test.{ts,tsx}"],
      thresholds: {
        // Per file, so well-tested files cannot hide an untested one.
        perFile: true,
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
});
