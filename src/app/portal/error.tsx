"use client";

import { ErrorScreen } from "@/components/error-screen";

// Keeps the portal's header and menu around a page that failed.
export default function PortalError({ retry }: { retry: () => void }) {
  return <ErrorScreen retry={retry} />;
}
