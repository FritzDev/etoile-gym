import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { type AddressInfo, createServer } from "node:net";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import {
  describeDatabase,
  reasonNotToRun,
  runCreateAdmin,
} from "@/lib/accounts/admin-cli";

const terminal = { input: true, output: true };

describe("reasonNotToRun", () => {
  test("allows a person at a terminal", () => {
    expect(reasonNotToRun({}, terminal)).toBeNull();
  });

  test.each([{ CI: "true" }, { CI: "1" }, { GITHUB_ACTIONS: "true" }])(
    "refuses CI, even with a terminal: %j",
    (env) => {
      expect(reasonNotToRun(env, terminal)).toContain("never runs in CI");
    },
  );

  test.each([
    { input: false, output: true },
    { input: true, output: false },
  ])("refuses piped input or output: %j", (isTerminal) => {
    expect(reasonNotToRun({}, isTerminal)).toContain("interactive terminal");
  });
});

// Invented credentials and reserved .invalid hosts: nothing here can reach a
// real database.
describe("describeDatabase", () => {
  // The driver fills in what an address leaves out from these.
  beforeEach(() => {
    for (const name of ["PGHOST", "PGPORT", "PGDATABASE", "PGSSLMODE"]) {
      vi.stubEnv(name, undefined);
    }
  });
  afterEach(() => vi.unstubAllEnvs());

  const address = (rest: string) =>
    `postgresql://some-user:some-password@${rest}`;

  test("shows the server and database, never the credentials", () => {
    expect(
      describeDatabase(address("db.invalid:6543/portal?sslmode=require")),
    ).toBe("db.invalid:6543/portal");
  });

  test.each([
    [
      "a host and port in the query",
      "localhost:5433/portal?host=db.example.invalid&port=5432",
      "db.example.invalid:5432/portal",
    ],
    [
      "the last of two hosts in the query",
      "db.invalid/portal?host=first.invalid&host=last.invalid",
      "last.invalid:5432/portal",
    ],
    [
      "an encoded host",
      "db%2Eexample.invalid/portal",
      "db.example.invalid:5432/portal",
    ],
    [
      "a socket in the query",
      "localhost/portal?host=/var/run/postgresql",
      "/var/run/postgresql:5432/portal",
    ],
    ["an IPv6 host", "[::1]:5433/portal", "[::1]:5433/portal"],
    [
      "a socket whose path has colons",
      "localhost/portal?host=/cloudsql/project:region:instance",
      "/cloudsql/project:region:instance:5432/portal",
    ],
    [
      'an encoded "@" in the query',
      "db.invalid/portal?application_name=admin%40example.com",
      "db.invalid:5432/portal",
    ],
    [
      "a database named only in the path",
      "db.invalid/portal?database=other&dbname=other",
      "db.invalid:5432/portal",
    ],
  ])("shows what the driver will use for %s", (_case, rest, shown) => {
    expect(describeDatabase(address(rest))).toBe(shown);
  });

  test("shows the port the driver takes from PGPORT", () => {
    vi.stubEnv("PGPORT", "6000");

    expect(describeDatabase(address("db.invalid/portal"))).toBe(
      "db.invalid:6000/portal",
    );
  });

  // A carriage return could overwrite the line on screen with another server.
  test("keeps hidden characters from rewriting the line", () => {
    expect(
      describeDatabase(
        address("db.invalid/portal%0A?host=other.invalid%0Dlocalhost%20"),
      ),
    ).toBe("other.invalid%0Dlocalhost%20:5432/portal%0A");
  });

  test.each([
    // The driver would pick one from PGDATABASE or the user name.
    ["names no database", address("db.invalid")],
    ["has an empty database", address("db.invalid/")],
    // An unencoded "/", "?" or "#" in a password ends the server part early.
    [
      "has part of the password as its database",
      "postgresql://some-user:12/some-password@db.invalid/portal",
    ],
    [
      "has part of the password in its query",
      "postgresql://some-user:12?some-password@db.invalid/portal",
    ],
    [
      "has part of the password in its fragment",
      "postgresql://some-user:12#some-password@db.invalid/portal",
    ],
    [
      "has a harmless-looking part of the password as its database",
      "postgresql://some-user:12/some?password@db.invalid/portal",
    ],
  ])("shows nothing when the address %s", (_case, databaseUrl) => {
    expect(describeDatabase(databaseUrl)).toBeNull();
  });

  // A stand-in server on this computer: it reads what is asked for, then hangs
  // up. It is reached through the same adapter as src/lib/core/db.ts.
  test("names the server and database the app's adapter connects to", async () => {
    const startups: string[] = [];
    const server = createServer((socket) => {
      socket.once("data", (data) => {
        startups.push(data.toString());
        socket.destroy();
      });
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    const databaseUrl = address(
      `db.example.invalid:1/portal?host=127.0.0.1&port=${port}`,
    );
    const client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl }),
    });

    try {
      await expect(client.$queryRaw`SELECT 1`).rejects.toThrow();
    } finally {
      await client.$disconnect();
      server.close();
    }

    expect(startups[0]).toContain("database\0portal\0");
    expect(describeDatabase(databaseUrl)).toBe(`127.0.0.1:${port}/portal`);
  });

  // Otherwise an upgrade could leave the prompt reading an address one way, and
  // the connection another.
  test("reads addresses with the adapter's own copy of the driver", () => {
    const here = createRequire(import.meta.url);
    const adapter = createRequire(here.resolve("@prisma/adapter-pg"));

    expect(here.resolve("pg")).toBe(adapter.resolve("pg"));
  });
});

describe("runCreateAdmin", () => {
  test("stops before asking anything when it cannot show the database", async () => {
    const printed: string[] = [];
    const ask = vi.fn(async () => "yes");

    const done = await runCreateAdmin({
      // Never reached.
      client: {} as PrismaClient,
      appUrl: "http://localhost:3000",
      databaseUrl: "postgresql://some-user:some-password@db.invalid",
      ask,
      print: (line) => printed.push(line),
    });

    expect(done).toBe(false);
    expect(ask).not.toHaveBeenCalled();
    expect(printed.join("\n")).toContain("DATABASE_URL");
    expect(printed.join("\n")).not.toMatch(/some-user|some-password/);
  });
});

// The real command, as Node runs it. Its output is captured here, so it is not
// a terminal.
describe("pnpm admin:create", () => {
  function run(env: Record<string, string>) {
    const parent: Record<string, string | undefined> = { ...process.env };
    delete parent.CI;
    delete parent.GITHUB_ACTIONS;
    return spawnSync(process.execPath, ["scripts/create-admin.ts"], {
      env: { ...parent, NODE_ENV: "test", ...env },
      encoding: "utf8",
      input: "admin@example.com\nAdmin Exemple\nyes\n",
    });
  }

  test("refuses to run in CI", () => {
    const result = run({ CI: "true" });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("never runs in CI");
    expect(result.stdout).toBe("");
  });

  test("refuses to run when its output is captured", () => {
    const result = run({});

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("interactive terminal");
    expect(result.stdout).toBe("");
  });
});
