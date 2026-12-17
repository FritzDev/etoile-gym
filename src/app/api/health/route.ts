// Uptime check that never reaches the database, storage or session. It can be
// pinged often without waking the free Neon database (docs/DEPLOYMENT.md).
const noStore = { "Cache-Control": "no-store" };

export function GET() {
  return Response.json({ status: "ok" }, { headers: noStore });
}
