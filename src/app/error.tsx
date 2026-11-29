"use client";

import { ErrorScreen } from "@/components/error-screen";

export default function RootError({ retry }: { retry: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <ErrorScreen retry={retry} />
    </main>
  );
}
