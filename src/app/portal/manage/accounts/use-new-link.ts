"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLeaveScreen } from "@/components/use-leave-screen";
import type { NewLink } from "./actions";

// A new link lives only in memory, and only while its screen is shown: never in
// an address, in browser storage, in a toast or in a log. On a shared phone,
// Back must not bring it back.
export function useNewLink() {
  const [link, setLink] = useState<NewLink | null>(null);
  // How many times the screen has been left.
  const departures = useRef(0);

  function forget() {
    departures.current += 1;
    setLink(null);
  }

  // Another page of the app is shown, and Next.js keeps this one, hidden.
  useLeaveScreen(forget);

  // The browser itself keeps the page for its Back button.
  const latestForget = useRef(forget);
  latestForget.current = forget;
  useEffect(() => {
    // At once: the page may be frozen as soon as this returns.
    const onPageHide = () => flushSync(() => latestForget.current());
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, []);

  // Call before asking for a link. The function it returns shows the link, and
  // answers false if the screen was left meanwhile: the link would otherwise
  // wait on a hidden page.
  function awaitLink() {
    const asked = departures.current;
    return (next: NewLink) => {
      if (departures.current !== asked) {
        return false;
      }
      setLink(next);
      return true;
    };
  }

  return { link, awaitLink, forget };
}
