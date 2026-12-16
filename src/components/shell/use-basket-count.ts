"use client";

import { useEffect, useState } from "react";
import {
  BASKET_CHANGED_EVENT,
  basketStorageKey,
  readBasket,
} from "@/lib/basket/basket";

// The number of lines in this account's basket, read from the phone. The shell
// cannot know it while rendering on the server: the basket is not in the
// database (docs/DECISIONS.md, 005). A write in another tab fires "storage"; a
// write in this one fires the basket's own event. Nothing is known until the
// first read: `ready` lets a screen show a placeholder instead of a wrong 0.
export function useBasketLineCount(userId: string): {
  count: number;
  ready: boolean;
} {
  const [count, setCount] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    function refresh() {
      try {
        const storage =
          typeof window === "undefined" ? null : window.localStorage;
        setCount(storage ? readBasket(storage, userId).lines.length : 0);
      } catch {
        // Storage can be blocked: show no count rather than a wrong one.
        setCount(0);
      }
      setReady(true);
    }

    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === basketStorageKey(userId)) {
        refresh();
      }
    }

    refresh();
    window.addEventListener(BASKET_CHANGED_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener(BASKET_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [userId]);

  return { count, ready };
}
