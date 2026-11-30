// What the seed hands to the database driver. The driver must get the parts that
// were checked, never the address: it can read another host from it than the
// check did.
import { beforeEach, expect, test, vi } from "vitest";
import { runSeed } from "@/lib/seed/seed";

const driver = vi.hoisted(() => vi.fn<(config: unknown) => void>());

vi.mock("@prisma/adapter-pg", () => ({
  PrismaPg: class {
    constructor(config: unknown) {
      driver(config);
    }
  },
}));

// Stands in for the client, so that nothing is contacted.
vi.mock("@/generated/prisma/client", () => ({
  PrismaClient: class {
    $transaction = async () => ({ status: "refused", reason: "Stand-in." });
    $disconnect = async () => {};
  },
}));

beforeEach(() => driver.mockClear());

const run = (env: Record<string, string>) => runSeed({ env, print: () => {} });

test("the driver gets the checked parts and nothing else", async () => {
  await run({
    DATABASE_URL: "postgresql://us%40er:p%40ss@[::1]:6000/my%2Dapp",
  });

  expect(driver.mock.calls).toStrictEqual([
    [
      {
        host: "::1",
        port: 6000,
        user: "us@er",
        password: "p@ss",
        database: "my-app",
      },
    ],
  ]);
});

test.each([
  [{ DATABASE_URL: "postgresql://user@db.example.invalid/app" }],
  [{ DATABASE_URL: "postgresql://user@localhost/app?host=192.0.2.1" }],
  [{ DATABASE_URL: "postgresql://user@localhost/app", CI: "true" }],
])("no driver is made for a refused run: %o", async (env) => {
  expect(await run(env)).toBe(false);
  expect(driver).not.toHaveBeenCalled();
});
