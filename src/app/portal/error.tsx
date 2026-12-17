"use client";

import { ErrorScreen } from "@/components/error-screen";
import { useReportBrowserError } from "@/components/use-error-report";

// Keeps the portal's header and menu around a page that failed. The nearest
// boundary catches a portal render error first, so it reports what reaches
// it, the way the root boundary does (docs/DECISIONS.md, 073).
export default function PortalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useReportBrowserError(error);

  return <ErrorScreen retry={retry} />;
}
