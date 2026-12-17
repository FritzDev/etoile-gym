// Uptime check that reaches the database through the pooled connection. Ping
// it rarely: each call wakes a sleeping Neon database (docs/DEPLOYMENT.md).
import { db } from "@/lib/core/db";
import { logError } from "@/lib/core/log";

const noStore = { "Cache-Control": "no-store" };
// The connection that wakes a sleeping Neon database can fail (P1001): retry
// once after a short delay, within a bound so a hung query answers 503 instead
// of reaching the platform's function timeout.
const timeoutMs = 8000;
const retryDelayMs = 500;

class HealthCheckTimeoutError extends Error {
  override name = "HealthCheckTimeoutError";
}

async function queryWithTimeout(timeout: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new HealthCheckTimeoutError()),
          timeout,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function GET() {
  try {
    const deadline = Date.now() + timeoutMs;
    try {
      await queryWithTimeout(timeoutMs);
    } catch {
      if (deadline - Date.now() <= retryDelayMs) {
        throw new HealthCheckTimeoutError();
      }
      await sleep(retryDelayMs);
      await queryWithTimeout(deadline - Date.now());
    }
  } catch (error) {
    // Only the error's kind: its message, stack or fields can carry a
    // connection string (CLAUDE.md, "This repository is public").
    logError("Database health check failed", error);
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: noStore },
    );
  }
  return Response.json({ status: "ok" }, { headers: noStore });
}
