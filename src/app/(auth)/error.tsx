"use client";

import { ErrorScreen } from "@/components/error-screen";
import { useReportBrowserError } from "@/components/use-error-report";

// The nearest boundary catches a sign-in or activation render error first,
// so it reports what reaches it, the way the root boundary does
// (docs/DECISIONS.md, 073).
export default function AuthError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useReportBrowserError(error);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <ErrorScreen retry={retry} />
    </main>
  );
}
