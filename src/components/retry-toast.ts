"use client";

import { toast } from "@/components/ui/toast";

// A failed read shows an error toast whose action asks again, so the reader can
// recover without finding the same button on the page (docs/DECISIONS.md, 055).
// The action closes the toast before it runs, or the new failure would stack a
// second copy of the same message.
export function retryToast(title: string, retry: () => void) {
  const id = toast.add({
    title,
    type: "error",
    actionProps: {
      children: "Réessayer",
      onClick: () => {
        toast.close(id);
        retry();
      },
    },
  });
  return id;
}
