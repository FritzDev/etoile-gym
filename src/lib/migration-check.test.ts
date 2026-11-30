import { describe, expect, test } from "vitest";
import {
  databaseName,
  MigrationCheckError,
  readDatabaseUrl,
  shadowDatabaseUrl,
} from "@/lib/migration-check";

const url = "postgresql://user:password@localhost:5433/etoile_gym";

function errorMessage(run: () => unknown) {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Expected an error");
}

describe("readDatabaseUrl", () => {
  test("returns DATABASE_URL and ignores a shadow override", () => {
    expect(
      readDatabaseUrl({
        DATABASE_URL: url,
        SHADOW_DATABASE_URL: "postgresql://user:password@localhost:5433/other",
      }),
    ).toBe(url);
  });

  test("explains a missing variable", () => {
    expect(() => readDatabaseUrl({})).toThrow(MigrationCheckError);
    expect(() => readDatabaseUrl({})).toThrow("DATABASE_URL: is missing");
  });

  test("explains a malformed variable without printing its value", () => {
    const message = errorMessage(() =>
      readDatabaseUrl({
        DATABASE_URL: "mysql://user:do-not-print@db.invalid/app",
      }),
    );

    expect(message).toContain("DATABASE_URL: must be a postgresql://");
    expect(message).not.toContain("do-not-print");
    expect(message).not.toContain("db.invalid");
  });
});

describe("databaseName", () => {
  test("reads the name after the server", () => {
    expect(databaseName(url)).toBe("etoile_gym");
  });

  test("decodes an encoded name", () => {
    expect(
      databaseName("postgresql://user:password@localhost:5433/%C3%A9toile_gym"),
    ).toBe("étoile_gym");
  });

  test("rejects a URL that names no database", () => {
    expect(() =>
      databaseName("postgresql://user:password@localhost:5433/"),
    ).toThrow("DATABASE_URL must name a database");
  });
});

describe("shadowDatabaseUrl", () => {
  test("adds _shadow to the database name, on the same server", () => {
    expect(shadowDatabaseUrl(url)).toBe(
      "postgresql://user:password@localhost:5433/etoile_gym_shadow",
    );
  });

  test("keeps the query string", () => {
    expect(shadowDatabaseUrl(`${url}?schema=public`)).toBe(
      "postgresql://user:password@localhost:5433/etoile_gym_shadow?schema=public",
    );
  });

  test.each(["localhost", "127.0.0.1", "[::1]"])(
    "never names the app database, on %s",
    (host) => {
      const app = `postgresql://user:password@${host}:5433/etoile_gym`;
      const shadow = shadowDatabaseUrl(app);

      expect(databaseName(shadow)).not.toBe(databaseName(app));
      expect(databaseName(shadow)).toBe("etoile_gym_shadow");
    },
  );

  test("keeps an encoded name encoded", () => {
    const app = "postgresql://user:password@localhost:5433/%C3%A9toile%5Fgym";

    expect(shadowDatabaseUrl(app)).toBe(
      "postgresql://user:password@localhost:5433/%C3%A9toile_gym_shadow",
    );
    expect(databaseName(shadowDatabaseUrl(app))).toBe("étoile_gym_shadow");
  });
});
