import { describe, expect, test } from "vitest";
import { DeploymentError, deploymentPlan } from "@/lib/core/deployment";

const pooled = "postgresql://app:pooled-secret@db-pooler.example.com/app";
const direct = "postgresql://app:direct-secret@db.example.com/app";

function errorMessage(run: () => unknown) {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(DeploymentError);
    return (error as Error).message;
  }
  throw new Error("Expected an error");
}

describe("deploymentPlan", () => {
  test("migrates a production build over the direct connection", () => {
    expect(
      deploymentPlan({
        VERCEL_ENV: "production",
        DATABASE_URL: pooled,
        MIGRATION_DATABASE_URL: direct,
      }),
    ).toEqual({ migrate: true, migrationDatabaseUrl: direct });
  });

  test.each(["preview", "development"])(
    "never migrates a %s build, whatever it is given",
    (environment) => {
      expect(
        deploymentPlan({
          VERCEL_ENV: environment,
          DATABASE_URL: pooled,
          MIGRATION_DATABASE_URL: direct,
        }),
      ).toEqual({ migrate: false, environment });
    },
  );

  test("refuses to guess when VERCEL_ENV is missing", () => {
    expect(
      errorMessage(() =>
        deploymentPlan({
          DATABASE_URL: pooled,
          MIGRATION_DATABASE_URL: direct,
        }),
      ),
    ).toContain("VERCEL_ENV is missing");
  });

  test("stops a production build without a direct connection", () => {
    expect(
      errorMessage(() =>
        deploymentPlan({ VERCEL_ENV: "production", DATABASE_URL: pooled }),
      ),
    ).toContain("MIGRATION_DATABASE_URL: is missing");
  });

  test("stops a production build without the app's connection", () => {
    expect(
      errorMessage(() =>
        deploymentPlan({
          VERCEL_ENV: "production",
          MIGRATION_DATABASE_URL: direct,
        }),
      ),
    ).toContain("DATABASE_URL: is missing");
  });

  test("refuses one connection used for both, without printing it", () => {
    const message = errorMessage(() =>
      deploymentPlan({
        VERCEL_ENV: "production",
        DATABASE_URL: direct,
        MIGRATION_DATABASE_URL: direct,
      }),
    );
    expect(message).toContain("they reach the same server");
    expect(message).not.toContain("direct-secret");
  });

  test.each([
    [
      "different options",
      "postgresql://app:direct-secret@db.example.com/app?sslmode=require",
    ],
    ["a different password", "postgresql://app:other@db.example.com/app"],
    ["an explicit default port", "postgres://app:x@DB.example.com:5432/app"],
  ])("refuses one connection pasted twice with %s", (_, migrationUrl) => {
    expect(
      errorMessage(() =>
        deploymentPlan({
          VERCEL_ENV: "production",
          DATABASE_URL: direct,
          MIGRATION_DATABASE_URL: migrationUrl,
        }),
      ),
    ).toContain("they reach the same server");
  });

  test.each([
    ["another database", "postgresql://app:x@db.example.com/other"],
    ["another user", "postgresql://admin:x@db.example.com/app"],
    ["another port", "postgresql://app:x@db.example.com:6543/app"],
  ])("accepts %s on the same server", (_, migrationUrl) => {
    expect(
      deploymentPlan({
        VERCEL_ENV: "production",
        DATABASE_URL: direct,
        MIGRATION_DATABASE_URL: migrationUrl,
      }),
    ).toEqual({ migrate: true, migrationDatabaseUrl: migrationUrl });
  });

  test("explains a malformed direct connection without printing it", () => {
    const message = errorMessage(() =>
      deploymentPlan({
        VERCEL_ENV: "production",
        DATABASE_URL: pooled,
        MIGRATION_DATABASE_URL: "mysql://app:do-not-print@db.invalid/app",
      }),
    );
    expect(message).toContain("MIGRATION_DATABASE_URL");
    expect(message).not.toContain("do-not-print");
  });
});
