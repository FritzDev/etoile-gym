"use client";

import { startTransition } from "react";

// A dialog or form that closes right after a Server Action answers would commit
// before the fresh render the action's refresh() asks for. A reader could then
// interact with the screen that render is about to replace: typing in a list
// filter, for instance, can have the previous term put back and hide their row.
// Closing in a transition commits the close with that render instead (Next.js,
// "Building interactive apps").
export function closeInTransition(close: () => void) {
  startTransition(close);
}
