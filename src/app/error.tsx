"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/error-screen";
import { reportBrowserError } from "@/instrumentation-client";

// Next.js keeps the error out of the screen's message: it can hold private
// details. The report keeps only the kind and the route
// (src/instrumentation-client.ts, docs/DECISIONS.md, 073).
export default function RootError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    reportBrowserError(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <ErrorScreen retry={retry} />
    </main>
  );
}
