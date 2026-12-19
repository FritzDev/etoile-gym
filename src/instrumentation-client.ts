// The browser side of error reporting (docs/DECISIONS.md, 073). Next.js runs
// this before hydration on every page. Without a DSN — development, tests, CI
// and the e2e build — the SDK is never started and nothing is sent.

import type { ErrorEvent, ExhaustiveDataCollection } from "@sentry/nextjs";
import * as Sentry from "@sentry/nextjs";
import { parseErrorReportEnv } from "@/lib/core/env";
import {
  createErrorReportLimiter,
  errorReportFingerprint,
  isErrorClientIntegration,
  isServerReportedBoundaryError,
  type RawErrorEvent,
  scrubErrorEvent,
} from "@/lib/core/error-report";

// `process.env.NEXT_PUBLIC_SENTRY_DSN` is inlined at build time: it is the
// only environment variable the browser can read, and a DSN is not a secret.
const { dsn } = parseErrorReportEnv({
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
});

// A bug that fires on every render must not spend a month of quota in a day:
// at most 3 reports per fingerprint leave one loaded page
// (docs/DECISIONS.md, 073).
const allowsFingerprint = createErrorReportLimiter(3);

// The kind of error and the route only (docs/DECISIONS.md, 073): no message,
// no request, no user, no breadcrumbs, and nothing the scrubber cannot clean.
function beforeSend(event: ErrorEvent): ErrorEvent | null {
  // The page's address comes from here, because the integration that adds it
  // (`HttpContext`) is removed: it also adds headers. The scrubber keeps the
  // route only: no query string, no fragment, no row id, no unknown segment.
  const scrubbed = scrubErrorEvent({
    ...(event as unknown as RawErrorEvent),
    request: { url: window.location.href },
  });
  if (scrubbed === null) {
    return null;
  }
  return allowsFingerprint(errorReportFingerprint(scrubbed))
    ? (scrubbed as unknown as ErrorEvent)
    : null;
}

if (dsn !== undefined) {
  Sentry.init({
    dsn,
    // Errors only (docs/DECISIONS.md, 073): no tracing, no logs, no
    // profiling, no replay, no feedback form, and no personally identifiable
    // information. This SDK version replaced `sendDefaultPii: false` with
    // per-category `dataCollection`: every category is off, and the
    // exhaustive type makes an SDK update that adds a category fail the
    // build instead of collecting silently.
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
    // Errors only (docs/DECISIONS.md, 073): of the SDK's default client
    // integrations, only the error ones are kept, by name
    // (`isErrorClientIntegration`) — `BrowserSession` sends a session
    // envelope on every page load, with no error, and `beforeSend` never
    // sees it; `Breadcrumbs` and `Console` carry URLs and console output.
    integrations: (defaults) =>
      defaults.filter((integration) =>
        isErrorClientIntegration(integration.name),
      ),
    // The SDK's own counts of dropped events are not errors either.
    sendClientReports: false,
    beforeSend,
  });
}

// Every error boundary reports through `useReportBrowserError`
// (src/components/use-error-report.ts): React catches render errors, so the
// SDK's global handlers never see them. A server render error arrives with
// a digest and without its message; `onRequestError` has already reported
// it, and the boundary stays silent.
export function reportBrowserError(error: unknown) {
  if (dsn !== undefined && !isServerReportedBoundaryError(error)) {
    Sentry.captureException(error);
  }
}
