"use client";

import { useLayoutEffect, useRef } from "react";

// Next.js keeps the pages left behind, hidden, with their state (Cache
// Components). React then runs the clean-up of their effects, as it does when
// they are removed: that is when this runs.
export function useLeaveScreen(onLeave: () => void) {
  const latest = useRef(onLeave);
  latest.current = onLeave;
  // A layout effect: it runs before the page is hidden.
  useLayoutEffect(() => () => latest.current(), []);
}
