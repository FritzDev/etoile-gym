import { createServer, type Socket } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { createPool, db } from "@/lib/core/db";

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

test("a server that never answers fails the query after the connect timeout", async () => {
  delete (globalThis as { prisma?: unknown }).prisma;
  const sockets: Socket[] = [];
  const server = createServer((socket) => sockets.push(socket));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  vi.stubEnv(
    "DATABASE_URL",
    `postgresql://user:password@127.0.0.1:${port}/app_test`,
  );
  const client = await reload();

  try {
    const started = Date.now();
    await expect(client.$queryRaw`SELECT 1`).rejects.toThrow(/timeout/i);
    await expect(
      client.$transaction((tx) => tx.$queryRaw`SELECT 1`),
    ).rejects.toThrow(/timeout/i);
    // Two waits of 5 s, one for the query and one for the transaction.
    expect(Date.now() - started).toBeGreaterThanOrEqual(9_500);
    expect(Date.now() - started).toBeLessThan(12_000);
  } finally {
    await client.$disconnect();
    for (const socket of sockets) socket.destroy();
    server.close();
  }
}, 20_000);

test("a connection left waiting by a query timeout is not reused", async () => {
  const pool = createPool({
    connectionString: process.env.DATABASE_URL,
    query_timeout: 200,
  });
  try {
    // As a transaction does: it gives the connection back without the error.
    const client = await pool.connect();
    await expect(client.query("SELECT pg_sleep(2)")).rejects.toThrow(
      "Query read timeout",
    );
    client.release();

    expect(pool.totalCount).toBe(0);
    await expect(pool.query("SELECT 1 AS one")).resolves.toMatchObject({
      rows: [{ one: 1 }],
    });
    expect(pool.totalCount).toBe(1);
  } finally {
    await pool.end();
  }
});

test("a burst of parallel queries and transactions succeeds", async () => {
  // Far more than the pool's connections: the others queue.
  const results = await Promise.all(
    Array.from({ length: 60 }, (_, index) =>
      index % 3 === 0
        ? db.$transaction((tx) => tx.$queryRaw`SELECT pg_sleep(0.05)::text`)
        : db.$queryRaw`SELECT pg_sleep(0.05)::text`,
    ),
  );

  expect(results).toHaveLength(60);
});
