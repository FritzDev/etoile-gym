// Also loaded by scripts run with Node: relative imports, with their extension.
import { PrismaPg } from "@prisma/adapter-pg";
import pg, { type PoolConfig } from "pg";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { parseDatabaseEnv } from "./env.ts";

// Per function instance. A cold catalogue visit (docs/DEPLOYMENT.md, "Measuring
// a visit", 2026-12-26) asks for 20 photos at once, each with 2 short session
// queries: they queue for a few connections instead of opening 10.
const MAX_CONNECTIONS = 5;
// Bounds opening a connection, and waiting for a free one. Neon gives a few
// hundred milliseconds to wake up, and on 2026-12-29 the first database health
// check after an idle spell took 1.8 s in all (warm: 0.1 s). It stays under the
// health route's 8 s, which leaves room for its retry.
const CONNECT_TIMEOUT_MS = 5_000;
// Neon's pooler can accept a connection and then leave the query waiting for up
// to 2 minutes. Far above the slowest statement of the app and its scripts.
const QUERY_TIMEOUT_MS = 10_000;
// Prisma gives a transaction 2 s to get a connection by default, less than a
// wake-up may need. Longer than the connect timeout, so that one is reported.
const TRANSACTION_MAX_WAIT_MS = CONNECT_TIMEOUT_MS + 1_000;

export function createPool(config: PoolConfig) {
  const pool = new pg.Pool({
    max: MAX_CONNECTIONS,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    ...config,
  });
  // After a query timeout the driver still waits for the answer: a transaction
  // would hand that stuck connection back to the pool. Close it instead.
  pool.on("release", (error, client) => {
    // With an error, the pool closes the connection itself.
    const { readyForQuery } = client as unknown as { readyForQuery: boolean };
    if (!error && !readyForQuery) {
      void client.end();
    }
  });
  return pool;
}

// One client per process: reloads in development must not open new pools.
const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

function createClient() {
  const { DATABASE_URL } = parseDatabaseEnv(process.env);
  return new PrismaClient({
    // $disconnect() ends the pool, so that scripts exit at once.
    adapter: new PrismaPg(createPool({ connectionString: DATABASE_URL }), {
      disposeExternalPool: true,
    }),
    transactionOptions: { maxWait: TRANSACTION_MAX_WAIT_MS },
  });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
