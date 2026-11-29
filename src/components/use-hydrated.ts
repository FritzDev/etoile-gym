"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// False in the server's HTML, true once React handles events. A form submitted
// before that would be sent by the browser itself.
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
