import { describe, expect, test } from "vitest";
import { parseEnv, parseTestEnv } from "@/lib/env";

const url = "postgresql://user:password@localhost:5433/app";

function errorMessage(run: () => unknown) {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Expected an error");
}

describe("parseEnv", () => {
  test.each(["postgresql", "postgres"])("accepts a %s:// URL", (protocol) => {
    const value = url.replace("postgresql", protocol);

    expect(parseEnv({ DATABASE_URL: value })).toEqual({ DATABASE_URL: value });
  });

  test("keeps only the declared variables", () => {
    expect(parseEnv({ DATABASE_URL: url, OTHER: "value" })).toEqual({
      DATABASE_URL: url,
    });
  });

  test("says which variable is missing", () => {
    expect(() => parseEnv({})).toThrow("DATABASE_URL: is missing");
  });

  test.each([
    "",
    "not a url",
    "mysql://user:password@localhost/app",
    "postgresql:app",
    "postgresql://",
  ])("rejects %j", (value) => {
    expect(() => parseEnv({ DATABASE_URL: value })).toThrow(
      "DATABASE_URL: must be a postgresql:// connection URL",
    );
  });

  test("never puts the value in the error message", () => {
    const message = errorMessage(() =>
      parseEnv({ DATABASE_URL: "mysql://user:do-not-print@db.invalid/app" }),
    );

    expect(message).not.toContain("do-not-print");
    expect(message).not.toContain("db.invalid");
  });
});

describe("parseTestEnv", () => {
  test("accepts a database ending with _test", () => {
    const value = `${url}_test?schema=public`;

    expect(parseTestEnv({ TEST_DATABASE_URL: value })).toEqual({
      TEST_DATABASE_URL: value,
    });
  });

  test("says that the variable is missing", () => {
    expect(() => parseTestEnv({})).toThrow("TEST_DATABASE_URL: is missing");
  });

  test.each([
    url,
    `${url}?options=_test`,
    "postgresql://user_test@localhost/app",
  ])("refuses a database that is not made for tests: %s", (value) => {
    expect(() => parseTestEnv({ TEST_DATABASE_URL: value })).toThrow(
      "TEST_DATABASE_URL: must name a database ending with _test",
    );
  });

  test("reports an invalid URL without printing it", () => {
    const message = errorMessage(() =>
      parseTestEnv({ TEST_DATABASE_URL: "do-not-print_test" }),
    );

    expect(message).toContain("TEST_DATABASE_URL");
    expect(message).not.toContain("do-not-print");
  });
});
