// Uptime check that never reaches the database, storage or session. It can be
// pinged often without waking the free Neon database (docs/DEPLOYMENT.md).
import { connection } from "next/server";

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  // Wait for a real request: with cacheComponents, a handler that reads no
  // runtime data is prerendered at build time and never runs in production.
  await connection();
  return Response.json({ status: "ok" }, { headers: noStore });
}
