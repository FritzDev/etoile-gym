"use client";

import { cn } from "cn";
import { ShoppingBasketIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { currentNavItem, navItemsFor } from "@/lib/core/navigation";
import { AccountMenu, type AccountUser } from "./account-menu";
import { ShellLogo } from "./shell-logo";
import { useBasketLineCount } from "./use-basket-count";

// The coaches' header on a computer: the logo, the four coach screens as links
// (with the basket's count) and the avatar. Gestion is in the account menu, not
// here. On a phone only the logo and the avatar remain, the tab bar taking over
// (docs/DECISIONS.md, 055).
export function CoachTopBar({ user }: { user: AccountUser & { role: Role } }) {
  const pathname = usePathname();
  const basketCount = useBasketLineCount(user.id).count;
  const items = navItemsFor(user.role)
    .filter((item) => item.href !== "/portal/basket")
    .map((item) =>
      item.href === "/portal/reservations"
        ? { ...item, label: "Mes réservations" }
        : item,
    );
  const basketCurrent = pathname === "/portal/basket";

  return (
    <header className="border-b border-border bg-background">
      {/* On a phone the nav and basket are hidden, so justify-between keeps the
          avatar at the right edge; on a computer the nav's flex-1 fills it. */}
      <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-3 px-4 lg:gap-8 lg:px-10">
        <ShellLogo className="shrink-0" preload />

        <nav
          aria-label="Navigation principale"
          className="hidden min-w-0 flex-1 gap-1 overflow-x-auto lg:flex"
        >
          {items.map((item) => {
            const current = currentNavItem(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={
                  current === "page" ? "page" : current ? "true" : undefined
                }
                className={cn(
                  "flex h-10 items-center rounded-[10px] px-3.5 text-sm whitespace-nowrap",
                  current
                    ? "bg-secondary font-semibold text-primary"
                    : "font-medium text-muted-foreground hover:bg-muted",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <Link
          href="/portal/basket"
          aria-current={basketCurrent ? "page" : undefined}
          aria-label={
            basketCount > 0
              ? `Panier, ${basketCount} ligne${basketCount > 1 ? "s" : ""}`
              : "Panier"
          }
          data-basket-count={basketCount}
          className={cn(
            "hidden h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold text-primary lg:flex",
            basketCurrent ? "border-primary bg-secondary" : "border-border",
          )}
        >
          <ShoppingBasketIcon aria-hidden="true" className="size-[18px]" />
          Panier
          <span
            aria-hidden="true"
            className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-primary px-1 text-xs text-primary-foreground"
          >
            {basketCount > 99 ? "99+" : basketCount}
          </span>
        </Link>

        <AccountMenu user={user} className="bg-background" />
        <span className="sr-only">Connecté : {user.name}</span>
      </div>
    </header>
  );
}
