import { describe, expect, test } from "vitest";
import {
  assertSchemaMatches,
  createDatabaseIfMissing,
  databaseName,
  MigrationCheckError,
  readDatabaseUrl,
  schemaDiffArgs,
  shadowDatabaseUrl,
} from "@/lib/core/migration-check";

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

type FakeResult = { rowCount?: number | null } | Error;

function fakeClient(results: FakeResult[]) {
  const queries: Array<{ text: string; values?: unknown[] }> = [];
  const query = async (text: string, values?: unknown[]) => {
    queries.push({ text, values });
    const result = results.shift();
    if (result instanceof Error) {
      throw result;
    }
    if (!result) {
      throw new Error("Unexpected query");
    }
    return { rowCount: result.rowCount ?? null };
  };
  return { client: { query }, queries };
}

describe("createDatabaseIfMissing", () => {
  test("does nothing when the database exists", async () => {
    const { client, queries } = fakeClient([{ rowCount: 1 }]);

    await createDatabaseIfMissing(client, "etoile_gym_shadow");

    expect(queries).toEqual([
      {
        text: "SELECT 1 FROM pg_database WHERE datname = $1",
        values: ["etoile_gym_shadow"],
      },
    ]);
  });

  test("creates the database when it is missing", async () => {
    const { client, queries } = fakeClient([
      { rowCount: 0 },
      { rowCount: null },
    ]);

    await createDatabaseIfMissing(client, "etoile_gym_shadow");

    expect(queries.map(({ text }) => text)).toEqual([
      "SELECT 1 FROM pg_database WHERE datname = $1",
      'CREATE DATABASE "etoile_gym_shadow"',
    ]);
  });

  test("ignores another run's already-exists error", async () => {
    const { client } = fakeClient([
      { rowCount: 0 },
      Object.assign(new Error("already exists"), { code: "42P04" }),
    ]);

    await expect(
      createDatabaseIfMissing(client, "etoile_gym_shadow"),
    ).resolves.toBeUndefined();
  });

  test("rethrows any other error", async () => {
    const denied = Object.assign(new Error("permission denied"), {
      code: "42501",
    });
    const { client } = fakeClient([{ rowCount: 0 }, denied]);

    await expect(
      createDatabaseIfMissing(client, "etoile_gym_shadow"),
    ).rejects.toBe(denied);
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

describe("assertSchemaMatches", () => {
  test("reads the database from the Prisma config and compares it to the schema", () => {
    expect(schemaDiffArgs).toContain("--from-config-datasource");
    expect(schemaDiffArgs).toContain("--to-schema");
    expect(schemaDiffArgs).toContain("prisma/schema.prisma");
    expect(schemaDiffArgs).toContain("--exit-code");
  });

  test("accepts a database that matches the schema", () => {
    expect(() =>
      assertSchemaMatches("etoile_gym_test", { status: 0 }),
    ).not.toThrow();
  });

  test("names the database and the missing migration when the schema differs", () => {
    const message = errorMessage(() =>
      assertSchemaMatches("etoile_gym_test", { status: 2 }),
    );

    expect(message).toContain('"etoile_gym_test"');
    expect(message).toContain("does not match prisma/schema.prisma");
    expect(message).toContain("pnpm db:check");
    expect(message).toContain("missing migration");
    expect(message).not.toContain("Drop and recreate");
  });

  test("fails when the comparison could not run", () => {
    const message = errorMessage(() =>
      assertSchemaMatches("etoile_gym_test", {
        status: null,
        error: new Error("spawn pnpm ENOENT"),
      }),
    );

    expect(message).toContain('"etoile_gym_test"');
    expect(message).toContain("spawn pnpm ENOENT");
  });

  test.each([1, null])("fails when the comparison exits with %s", (status) => {
    const message = errorMessage(() =>
      assertSchemaMatches("etoile_gym_test", { status }),
    );

    expect(message).toContain('"etoile_gym_test"');
    expect(message).toContain("failed with exit code");
  });
});
