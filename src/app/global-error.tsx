"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/error-screen";
import { reportBrowserError } from "@/instrumentation-client";
import "./globals.css";

// Replaces the root layout when that layout itself fails.
export default function GlobalError({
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
    <html lang="fr">
      <body>
        <title>Erreur · Etoile Gym</title>
        <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
          <ErrorScreen retry={retry} />
        </main>
      </body>
    </html>
  );
}
