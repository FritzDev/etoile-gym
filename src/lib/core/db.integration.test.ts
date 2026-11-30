import { afterEach, expect, test, vi } from "vitest";
import { db } from "@/lib/core/db";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function reload() {
  vi.resetModules();
  return (await import("@/lib/core/db")).db;
}

test("Prisma queries the real test database", async () => {
  const rows = await db.$queryRaw<{ name: string }[]>`
    SELECT current_database()::text AS name`;

  expect(rows[0]?.name).toMatch(/_test$/);
});

test("a development reload keeps the same client", async () => {
  expect(await reload()).toBe(db);
});

test("production does not keep a client on the global object", async () => {
  const globalForPrisma = globalThis as { prisma?: unknown };
  delete globalForPrisma.prisma;
  vi.stubEnv("NODE_ENV", "production");

  const client = await reload();

  expect(globalForPrisma.prisma).toBeUndefined();
  await client.$disconnect();
});

test("refuses to create a client without a database URL", async () => {
  delete (globalThis as { prisma?: unknown }).prisma;
  vi.stubEnv("DATABASE_URL", undefined);

  await expect(reload()).rejects.toThrow("DATABASE_URL: is missing");
});

test("a query fails when the server cannot be reached", async () => {
  delete (globalThis as { prisma?: unknown }).prisma;
  // Nothing listens on port 1.
  vi.stubEnv("DATABASE_URL", "postgresql://user:password@127.0.0.1:1/app_test");

  const client = await reload();

  await expect(client.$queryRaw`SELECT 1`).rejects.toThrow();
  await client.$disconnect();
});
