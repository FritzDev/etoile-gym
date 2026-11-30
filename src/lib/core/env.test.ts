import { describe, expect, test } from "vitest";
import {
  parseAppUrlEnv,
  parseDatabaseEnv,
  parseE2eEnv,
  parseEnv,
  parseTestEnv,
} from "@/lib/core/env";

const url = "postgresql://user:password@localhost:5433/app";
const secret = "unit-test-secret-unit-test-secret";

const valid = {
  DATABASE_URL: url,
  BETTER_AUTH_SECRET: secret,
  BETTER_AUTH_URL: "http://localhost:3000",
};

function errorMessage(run: () => unknown) {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Expected an error");
}

describe("parseDatabaseEnv", () => {
  test.each(["postgresql", "postgres"])("accepts a %s:// URL", (protocol) => {
    const value = url.replace("postgresql", protocol);

    expect(parseDatabaseEnv({ DATABASE_URL: value })).toEqual({
      DATABASE_URL: value,
    });
  });

  test("does not ask for the other variables", () => {
    expect(parseDatabaseEnv({ DATABASE_URL: url, OTHER: "value" })).toEqual({
      DATABASE_URL: url,
    });
  });

  test("says which variable is missing", () => {
    expect(() => parseDatabaseEnv({})).toThrow("DATABASE_URL: is missing");
  });

  test.each([
    "",
    "not a url",
    "mysql://user:password@localhost/app",
    "postgresql:app",
    "postgresql://",
  ])("rejects %j", (value) => {
    expect(() => parseDatabaseEnv({ DATABASE_URL: value })).toThrow(
      "DATABASE_URL: must be a postgresql:// connection URL",
    );
  });

  test("never puts the value in the error message", () => {
    const message = errorMessage(() =>
      parseDatabaseEnv({
        DATABASE_URL: "mysql://user:do-not-print@db.invalid/app",
      }),
    );

    expect(message).not.toContain("do-not-print");
    expect(message).not.toContain("db.invalid");
  });
});

describe("parseAppUrlEnv", () => {
  test.each([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
    "https://portal.example.com",
    "https://portal.example.com/",
  ])("accepts %s", (value) => {
    expect(parseAppUrlEnv({ BETTER_AUTH_URL: value })).toEqual({
      BETTER_AUTH_URL: new URL(value).origin,
    });
  });

  // Over plain HTTP, the session cookie would not be Secure.
  test.each([
    "http://portal.example.com",
    "http://localhost.example.com",
    "http://192.0.2.10:3000",
  ])("refuses plain HTTP away from this computer: %s", (value) => {
    expect(() => parseAppUrlEnv({ BETTER_AUTH_URL: value })).toThrow(
      "BETTER_AUTH_URL: must use https:// except on localhost",
    );
  });

  // Activation links are built from this value.
  test.each([
    "https://portal.example.com/app",
    "https://portal.example.com/?a=1",
    "https://portal.example.com/#a",
    "https://user:password@portal.example.com",
  ])("refuses anything but an origin: %s", (value) => {
    expect(() => parseAppUrlEnv({ BETTER_AUTH_URL: value })).toThrow(
      "BETTER_AUTH_URL: must be an origin",
    );
  });

  test.each(["", "portal.example.com", "ftp://portal.example.com"])(
    "rejects %j",
    (value) => {
      expect(() => parseAppUrlEnv({ BETTER_AUTH_URL: value })).toThrow(
        "BETTER_AUTH_URL: must be an http:// or https:// URL",
      );
    },
  );

  test("says that the variable is missing", () => {
    expect(() => parseAppUrlEnv({})).toThrow("BETTER_AUTH_URL: is missing");
  });
});

describe("parseEnv", () => {
  test("keeps only the declared variables", () => {
    expect(parseEnv({ ...valid, OTHER: "value" })).toEqual(valid);
  });

  test("lists every missing variable", () => {
    const message = errorMessage(() => parseEnv({}));

    expect(message).toContain("DATABASE_URL: is missing");
    expect(message).toContain("BETTER_AUTH_SECRET: is missing");
    expect(message).toContain("BETTER_AUTH_URL: is missing");
  });

  test.each(["", "too-short-to-be-a-secret"])(
    "refuses a secret shorter than 32 characters: %j",
    (value) => {
      expect(() => parseEnv({ ...valid, BETTER_AUTH_SECRET: value })).toThrow(
        "BETTER_AUTH_SECRET: must be at least 32 characters",
      );
    },
  );

  test("never puts the secret in the error message", () => {
    const message = errorMessage(() =>
      parseEnv({ ...valid, BETTER_AUTH_SECRET: "do-not-print" }),
    );

    expect(message).not.toContain("do-not-print");
  });
});

describe.each([
  { parse: parseTestEnv, name: "TEST_DATABASE_URL", suffix: "_test" },
  { parse: parseE2eEnv, name: "E2E_DATABASE_URL", suffix: "_e2e" },
] as const)("$name", ({ parse, name, suffix }) => {
  test(`accepts a database ending with ${suffix}`, () => {
    const value = `${url}${suffix}?schema=public`;

    expect(parse({ [name]: value })).toEqual({ [name]: value });
  });

  test("says that the variable is missing", () => {
    expect(() => parse({})).toThrow(`${name}: is missing`);
  });

  // These databases are emptied by tests.
  test.each([
    url,
    `${url}?options=${suffix}`,
    `postgresql://user${suffix}@localhost/app`,
  ])("refuses a database that is not made for it: %s", (value) => {
    expect(() => parse({ [name]: value })).toThrow(
      `${name}: must name a database ending with ${suffix}`,
    );
  });

  test("reports an invalid URL without printing it", () => {
    const message = errorMessage(() =>
      parse({ [name]: `do-not-print${suffix}` }),
    );

    expect(message).toContain(name);
    expect(message).not.toContain("do-not-print");
  });
});
