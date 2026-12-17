import { describe, expect, test } from "vitest";
import {
  parseAppUrlEnv,
  parseDatabaseEnv,
  parseE2eEnv,
  parseEnv,
  parseErrorReportEnv,
  parseStorageEnv,
  parseTestEnv,
  parseTestStorageEnv,
} from "@/lib/core/env";

const url = "postgresql://user:password@localhost:5433/app";
const secret = "unit-test-secret-unit-test-secret";

const storage = {
  STORAGE_ENDPOINT: "http://127.0.0.1:8333",
  STORAGE_REGION: "us-east-1",
  STORAGE_BUCKET: "etoile-gym-dev",
  STORAGE_ACCESS_KEY_ID: "local-access-key",
  STORAGE_SECRET_ACCESS_KEY: "local-secret-key",
};

const valid = {
  DATABASE_URL: url,
  BETTER_AUTH_SECRET: secret,
  BETTER_AUTH_URL: "http://localhost:3000",
  ...storage,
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

describe("parseStorageEnv", () => {
  test("accepts the local server", () => {
    expect(
      parseStorageEnv({
        ...storage,
        STORAGE_ENDPOINT: "http://127.0.0.1:8333/",
      }),
    ).toEqual({ ...storage, STORAGE_ENDPOINT: "http://127.0.0.1:8333" });
  });

  test.each(["https://storage.example.com", "https://storage.example.com/"])(
    "accepts an https endpoint: %s",
    (endpoint) => {
      expect(
        parseStorageEnv({ ...storage, STORAGE_ENDPOINT: endpoint }),
      ).toMatchObject({ STORAGE_ENDPOINT: "https://storage.example.com" });
    },
  );

  test("refuses plain HTTP away from this computer", () => {
    expect(() =>
      parseStorageEnv({
        ...storage,
        STORAGE_ENDPOINT: "http://storage.example.com",
      }),
    ).toThrow("STORAGE_ENDPOINT: must use https:// except on localhost");
  });

  test.each([
    "https://storage.example.com/bucket",
    "https://storage.example.com/?x=1",
    "https://user:password@storage.example.com",
  ])("refuses anything but an origin: %s", (endpoint) => {
    expect(() =>
      parseStorageEnv({ ...storage, STORAGE_ENDPOINT: endpoint }),
    ).toThrow("STORAGE_ENDPOINT: must be an origin");
  });

  test.each([
    ["STORAGE_BUCKET", "Etoile-Gym"],
    ["STORAGE_BUCKET", "ab"],
    ["STORAGE_BUCKET", "-bucket"],
    ["STORAGE_REGION", "EU Central"],
    ["STORAGE_ACCESS_KEY_ID", ""],
    ["STORAGE_SECRET_ACCESS_KEY", ""],
  ])("refuses an invalid %s: %j", (name, value) => {
    expect(() => parseStorageEnv({ ...storage, [name]: value })).toThrow(name);
  });

  test("lists every missing storage variable", () => {
    const message = errorMessage(() => parseStorageEnv({}));

    for (const name of Object.keys(storage)) {
      expect(message).toContain(`${name}: is missing`);
    }
  });

  test("never puts a credential in the error message", () => {
    const message = errorMessage(() =>
      parseStorageEnv({ ...storage, STORAGE_SECRET_ACCESS_KEY: "" }),
    );

    expect(message).not.toContain(storage.STORAGE_SECRET_ACCESS_KEY);
  });

  // Vercel reserves some prefixes and sets AWS_* itself; a name it owns would
  // collide with the host. None names a provider either (decision 032).
  test("uses no reserved or provider-specific name", () => {
    const reserved = ["AWS_", "VERCEL_", "NEXT_PUBLIC_", "NODE_"];
    for (const name of Object.keys(storage)) {
      expect(
        reserved.some((prefix) => name.startsWith(prefix)),
        name,
      ).toBe(false);
      expect(name.toUpperCase()).not.toContain("NEON");
    }
  });
});

describe("parseTestStorageEnv", () => {
  test("accepts a test bucket", () => {
    expect(
      parseTestStorageEnv({ TEST_STORAGE_BUCKET: "etoile-gym-test" }),
    ).toEqual({ TEST_STORAGE_BUCKET: "etoile-gym-test" });
  });

  test("says that the variable is missing", () => {
    expect(() => parseTestStorageEnv({})).toThrow(
      "TEST_STORAGE_BUCKET: is missing",
    );
  });

  test("refuses an invalid bucket name", () => {
    expect(() =>
      parseTestStorageEnv({ TEST_STORAGE_BUCKET: "Not A Bucket" }),
    ).toThrow("TEST_STORAGE_BUCKET: must be a valid S3 bucket name");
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
    expect(message).toContain("STORAGE_ENDPOINT: is missing");
    expect(message).toContain("STORAGE_BUCKET: is missing");
    expect(message).toContain("STORAGE_ACCESS_KEY_ID: is missing");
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

describe("parseErrorReportEnv", () => {
  const dsn =
    "https://0123456789abcdef0123456789abcdef@o000000.ingest.sentry.io/0000000";

  // Absent, the app sends nothing anywhere (docs/DECISIONS.md, 073): that is
  // the state of development, tests, CI and the e2e build.
  test("is absent without the variable", () => {
    expect(parseErrorReportEnv({})).toEqual({ dsn: undefined });
  });

  test("treats an empty value as absent", () => {
    expect(parseErrorReportEnv({ NEXT_PUBLIC_SENTRY_DSN: "" })).toEqual({
      dsn: undefined,
    });
  });

  test("reads a DSN", () => {
    expect(parseErrorReportEnv({ NEXT_PUBLIC_SENTRY_DSN: dsn })).toEqual({
      dsn,
    });
  });

  test.each([
    "not a url",
    "https://00000000000000000000000000000000@o000000.ingest.eu.sentry.io",
    "http://00000000000000000000000000000000@o000000.ingest.eu.sentry.io/0",
  ])("refuses %j", (value) => {
    expect(() =>
      parseErrorReportEnv({ NEXT_PUBLIC_SENTRY_DSN: value }),
    ).toThrow("NEXT_PUBLIC_SENTRY_DSN: must be an https:// Sentry DSN");
  });

  test("never puts the DSN in the error message", () => {
    const message = errorMessage(() =>
      parseErrorReportEnv({
        NEXT_PUBLIC_SENTRY_DSN: "https://do-not-print@example.invalid",
      }),
    );

    expect(message).toContain("NEXT_PUBLIC_SENTRY_DSN:");
    expect(message).not.toContain("do-not-print");
  });
});

describe.each([
  {
    parse: parseTestEnv,
    name: "TEST_DATABASE_URL",
    suffix: "_test",
    defaults: {},
  },
  {
    parse: parseE2eEnv,
    name: "E2E_DATABASE_URL",
    suffix: "_e2e",
    defaults: { E2E_PORT: 3100 },
  },
] as const)("$name", ({ parse, name, suffix, defaults }) => {
  test(`accepts a database ending with ${suffix}`, () => {
    const value = `${url}${suffix}?schema=public`;

    expect(parse({ [name]: value })).toEqual({ [name]: value, ...defaults });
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

describe("parseE2eEnv E2E_PORT", () => {
  const e2e = { E2E_DATABASE_URL: `${url}_e2e` };

  test("defaults to the port the suite has always used", () => {
    expect(parseE2eEnv(e2e).E2E_PORT).toBe(3100);
  });

  test("reads the port the environment sets", () => {
    expect(parseE2eEnv({ ...e2e, E2E_PORT: "3200" }).E2E_PORT).toBe(3200);
  });

  test.each(["", "not-a-port", "0", "65536", "31.5"])(
    "refuses a port that is not one: %s",
    (value) => {
      expect(() => parseE2eEnv({ ...e2e, E2E_PORT: value })).toThrow(
        "E2E_PORT: must be a port number",
      );
    },
  );
});
