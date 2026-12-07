"use client";

import { ArrowRightIcon, ShoppingBasketIcon } from "lucide-react";
import Link from "next/link";
import { useBasketLineCount } from "@/components/shell/use-basket-count";

// The phone's basket shortcut, above the tab bar. The basket is on the phone
// and holds no stock (docs/DECISIONS.md, 005); its line count follows a write
// from the costume screen without a reload.
export function CatalogueBasketButton({ userId }: { userId: string }) {
  // Nothing is known before the first read: show a dash rather than a wrong 0,
  // as the home screen's basket tile does.
  const { count, ready } = useBasketLineCount(userId);
  const lines = ready ? count : null;

  return (
    <Link
      href="/portal/basket"
      data-basket-count={lines !== null && lines > 0 ? lines : undefined}
      aria-label={
        lines !== null && lines > 0
          ? `Voir le panier, ${lines} ligne${lines > 1 ? "s" : ""}`
          : "Voir le panier"
      }
      className="fixed inset-x-5 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex h-14 items-center justify-between rounded-2xl bg-primary px-4.5 text-primary-foreground shadow-lg lg:hidden"
    >
      <span className="flex items-center gap-2.5 text-[15px] font-semibold">
        <span
          aria-hidden="true"
          className="flex size-7 min-w-7 items-center justify-center rounded-full bg-background text-sm text-primary"
        >
          {lines === null ? "–" : lines > 99 ? "99+" : lines}
        </span>
        Voir le panier
      </span>
      <span className="flex items-center gap-2">
        <ShoppingBasketIcon aria-hidden="true" className="size-5" />
        <ArrowRightIcon aria-hidden="true" className="size-4" />
      </span>
    </Link>
  );
}
