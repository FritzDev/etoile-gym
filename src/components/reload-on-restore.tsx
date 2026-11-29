"use client";

import { useEffect } from "react";

// The Back button can bring a page back from the browser's memory, without
// asking the server. Reload it, so a signed-out phone shows nothing.
export function ReloadOnRestore() {
  useEffect(() => {
    const reload = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", reload);
    return () => window.removeEventListener("pageshow", reload);
  }, []);
  return null;
}
