// Uptime check that reaches the database through the pooled connection. Ping
// it rarely: each call wakes a sleeping Neon database (docs/DEPLOYMENT.md).
import { db } from "@/lib/core/db";
import { logError } from "@/lib/core/log";

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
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
