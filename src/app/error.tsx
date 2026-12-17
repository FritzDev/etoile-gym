"use client";

import { ErrorScreen } from "@/components/error-screen";
import { useReportBrowserError } from "@/components/use-error-report";

// Next.js keeps the error out of the screen's message: it can hold private
// details. The report keeps only the kind and the route
// (src/components/use-error-report.ts, docs/DECISIONS.md, 073).
export default function RootError({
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
