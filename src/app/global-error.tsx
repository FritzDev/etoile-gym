"use client";

import { ErrorScreen } from "@/components/error-screen";
import "./globals.css";

// Replaces the root layout when that layout itself fails.
export default function GlobalError({ retry }: { retry: () => void }) {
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
