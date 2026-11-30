// The two checks the seed makes before it connects. The third one asks the
// database: see seed.integration.test.ts. Remote addresses here use reserved
// names and ranges that reach no server.
import { describe, expect, test } from "vitest";
import { localDatabaseTarget, seedEnvironmentRefusal } from "@/lib/seed/seed";

describe("the environment", () => {
  test.each([{}, { NODE_ENV: "development" }, { NODE_ENV: "test" }])(
    "%o is accepted",
    (env) => {
      expect(seedEnvironmentRefusal(env)).toBeNull();
    },
  );

  test("production is refused", () => {
    expect(seedEnvironmentRefusal({ NODE_ENV: "production" })).toContain(
      "NODE_ENV",
    );
  });

  test.each(["VERCEL", "VERCEL_ENV", "CI", "GITHUB_ACTIONS"])(
    "%s is refused, whatever its value",
    (name) => {
      for (const value of ["1", "true", "false", ""]) {
        expect(seedEnvironmentRefusal({ [name]: value })).toContain(name);
      }
    },
  );
});

describe("the address", () => {
  const url = (rest: string) => `postgresql://user:example-password@${rest}`;

  test.each([
    [url("localhost:5433/app"), "localhost", 5433],
    [url("127.0.0.1/app"), "127.0.0.1", 5432],
    [url("[::1]:6000/app"), "::1", 6000],
  ])("%s is accepted", (address, host, port) => {
    expect(localDatabaseTarget(address)).toEqual({
      status: "local",
      target: {
        host,
        port,
        user: "user",
        password: "example-password",
        database: "app",
      },
    });
  });

  test("encoded characters are decoded", () => {
    expect(
      localDatabaseTarget("postgres://a%40b:p%3Fq%23r@localhost/my%2Dapp"),
    ).toMatchObject({
      target: { user: "a@b", password: "p?q#r", database: "my-app" },
    });
  });

  test("a missing password stays empty", () => {
    expect(
      localDatabaseTarget("postgresql://user@localhost/app"),
    ).toMatchObject({ status: "local", target: { password: "" } });
  });

  const notHere = "must point to this computer";
  const noExtras = "no query string or fragment";
  const incomplete = "must name a user and one database";

  test.each([
    ["nothing", undefined, "is missing"],
    ["an empty value", "", "is missing"],
    ["text", "not an address", "cannot be read"],
    ["another protocol", "mysql://user@localhost/app", "postgresql://"],
    ["a web address", "https://user@localhost/app", "postgresql://"],
    ["a remote name", url("db.example.invalid/app"), notHere],
    ["a remote number", url("192.0.2.1:5432/app"), notHere],
    ["a name ending like ours", url("localhost.example.invalid/app"), notHere],
    ["a number ending like ours", url("127.0.0.1.invalid/app"), notHere],
    ["every interface", url("0.0.0.0/app"), notHere],
    ["another loopback number", url("127.0.0.2/app"), notHere],
    ["a short number", url("127.1/app"), notHere],
    ["no host", "postgresql:///app", notHere],
    ["two hosts", url("localhost,db.example.invalid/app"), notHere],
    [
      "a second host in the query",
      url("localhost:5433/app?host=db.example.invalid&port=5432"),
      noExtras,
    ],
    ["a socket in the query", url("localhost/app?host=/tmp"), noExtras],
    ["any other option", url("localhost/app?sslmode=require"), noExtras],
    ["an empty query", url("localhost/app?"), noExtras],
    ["a fragment", url("localhost/app#x"), noExtras],
    ["no user", "postgresql://localhost/app", incomplete],
    ["no database", url("localhost"), incomplete],
    ["an empty database", url("localhost/"), incomplete],
    ["a longer path", url("localhost/app/other"), incomplete],
    ["an encoded slash", url("localhost/app%2Fother"), incomplete],
    ["port 0", url("localhost:0/app"), incomplete],
    ["a port that is no number", url("localhost:abc/app"), "cannot be read"],
    ["a broken encoding", url("localhost/%zz"), "cannot be read"],
  ])("%s is refused", (_, address, reason) => {
    const result = localDatabaseTarget(address);

    expect(result.status).toBe("refused");
    expect(result).toHaveProperty("reason", expect.stringContaining(reason));
  });

  // A password with an unencoded slash moves part of itself into the path, and
  // the user name into the host. So no part of the address is ever quoted.
  test.each([
    url("db.example.invalid/app"),
    "postgresql://example-user:12/example-password@db.example.invalid/app",
    url("localhost/app?password=example-password"),
  ])("the refusal of %s quotes none of it", (address) => {
    const result = localDatabaseTarget(address);
    const reason = result.status === "refused" ? result.reason : "";

    expect(reason).not.toBe("");
    expect(reason).not.toMatch(/example-|invalid|\/app/);
  });
});
