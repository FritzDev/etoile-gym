"use client";

import { ErrorScreen } from "@/components/error-screen";

// Keeps the catalogue's header around a page that failed.
export default function CatalogueError({ retry }: { retry: () => void }) {
  return <ErrorScreen retry={retry} />;
}
