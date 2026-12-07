"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

// Applies a list's filters to the address, the one way every list does it.
// The list adds `p` to the address itself, so a filter change starts again at
// the first page; applying the same filters is no navigation for the router,
// which then needs a refresh (docs/lessons-learned.md, L36). A slow navigation
// keeps the previous screen mounted: `isPending` lets the form dim and refuse
// input meanwhile.
export function useListNavigation() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function navigate(href: string) {
    const current = new URL(window.location.href);
    current.searchParams.delete("p");
    const same = `${current.pathname}${current.search}` === href;
    startTransition(() => {
      router.replace(href);
      if (same) {
        router.refresh();
      }
    });
  }

  return { isPending, navigate };
}
