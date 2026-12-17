// The server side of error reporting (docs/DECISIONS.md, 073). Imported by
// `instrumentation.ts` only, and named the way Sentry's manual setup names it
// so the setup guide still reads. The DSN is absent in development, tests, CI
// and the e2e build: nothing is then sent, and the SDK is not even started.

import type { ErrorEvent, ExhaustiveDataCollection } from "@sentry/nextjs";
import * as Sentry from "@sentry/nextjs";
import { parseErrorReportEnv } from "@/lib/core/env";
import {
  createDailyErrorReportCap,
  type RawErrorEvent,
  scrubErrorEvent,
} from "@/lib/core/error-report";

const { dsn } = parseErrorReportEnv(process.env);

// The app's own stand-in for the per-key rate limits the free plan does not
// offer: at most 300 events a day leave one server instance
// (docs/DECISIONS.md, 073). Sentry's spike protection, which stays on, still
// caps what the account accepts.
const allowsDailyCap = createDailyErrorReportCap(300);

// The kind of error and the route only (docs/DECISIONS.md, 073): no message,
// no request, no user, no context, and nothing the scrubber cannot clean.
function beforeSend(event: ErrorEvent): ErrorEvent | null {
  const scrubbed = scrubErrorEvent(event as unknown as RawErrorEvent);
  return scrubbed === null || !allowsDailyCap()
    ? null
    : (scrubbed as unknown as ErrorEvent);
}

if (dsn !== undefined) {
  Sentry.init({
    dsn,
    // Errors only (docs/DECISIONS.md, 073): no tracing, no logs, no
    // profiling, no replay, and no personally identifiable information. This
    // SDK version replaced `sendDefaultPii: false` with per-category
    // `dataCollection`: every category is off, and the exhaustive type makes
    // an SDK update that adds a category fail the build instead of
    // collecting silently.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    } satisfies ExhaustiveDataCollection,
    tracesSampleRate: 0,
    beforeSend,
  });
}
