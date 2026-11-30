// The HTTP surface of Better Auth. The library defines many endpoints (sign-up,
// profile and password changes, and more): only these are reachable, so a
// library upgrade cannot expose a new one.
import { auth } from "@/lib/auth/auth";
import { logError } from "@/lib/core/log";

const allowedRequests = new Set([
  "POST /api/auth/sign-in/email",
  "POST /api/auth/sign-out",
]);

export async function handleAuthRequest(request: Request) {
  const { pathname } = new URL(request.url);
  if (!allowedRequests.has(`${request.method} ${pathname}`)) {
    return new Response("Not Found", { status: 404 });
  }
  try {
    return await auth.handler(request);
  } catch (error) {
    logError("Authentication request failed", error);
    return new Response(null, { status: 500 });
  }
}
