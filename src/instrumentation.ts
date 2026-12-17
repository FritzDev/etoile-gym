// Server instrumentation (docs/DECISIONS.md, 073). `register` starts the
// Sentry SDK once per server instance, and `onRequestError` is the hook
// Next.js calls for every unhandled server error: Server Components, Server
// Actions, Route Handlers. The SDK reports through `beforeSend`, which keeps
// only the kind of error and the route (src/sentry.server.config.ts).

import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
}

// Sentry's own wrapper: it also skips Next.js's prerender control-flow errors
// (redirects and not-found are not errors), tags the route pattern and waits
// for the report to leave before the response ends.
export const onRequestError: Instrumentation.onRequestError =
  Sentry.captureRequestError;
