"use client";

import { useEffect } from "react";
import { reportBrowserError } from "@/instrumentation-client";

// Every error boundary reports the same way (docs/DECISIONS.md, 073): the
// nearest boundary catches a render error first — the portal's, the
// auth group's — so each one reports what reaches it, or the error never
// leaves the app. A server render error arrives with a digest and without
// its message; `reportBrowserError` stays silent about those, because
// `onRequestError` has already reported them: one error, one report.
export function useReportBrowserError(error: unknown) {
  useEffect(() => {
    reportBrowserError(error);
  }, [error]);
}
