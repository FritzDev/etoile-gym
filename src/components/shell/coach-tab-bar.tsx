"use client";

import {
  CalendarDaysIcon,
  HouseIcon,
  ShirtIcon,
  ShoppingBasketIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import {
  currentNavItem,
  type NavItem,
  navItemsFor,
} from "@/lib/core/navigation";
import { useBasketLineCount } from "./use-basket-count";

const icons = {
  "/portal": HouseIcon,
  "/portal/catalogue": ShirtIcon,
  "/portal/basket": ShoppingBasketIcon,
  "/portal/reservations": CalendarDaysIcon,
} as const;

function iconFor(href: string) {
  return icons[href as keyof typeof icons] ?? HouseIcon;
}

// The phone's four tabs, the same for every role. Gestion is not one of them:
// an admin opens it from the account menu. Under Gestion no tab is active
// (docs/DECISIONS.md, 055).
export function CoachTabBar({ userId, role }: { userId: string; role: Role }) {
  const pathname = usePathname();
  const basketCount = useBasketLineCount(userId).count;
  const items: NavItem[] = navItemsFor(role);

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <ul className="mx-auto flex max-w-3xl">
        {items.map((item) => {
          const current = currentNavItem(pathname, item.href) === "page";
          const Icon = iconFor(item.href);
          const count = item.href === "/portal/basket" ? basketCount : 0;
          const label =
            count > 0
              ? `Panier, ${count} ligne${count > 1 ? "s" : ""}`
              : undefined;
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                aria-label={label}
                data-basket-count={count > 0 ? count : undefined}
                className={`flex min-h-11 flex-col items-center gap-1 py-1.5 text-[11px] leading-4 ${
                  current
                    ? "font-semibold text-primary"
                    : "font-medium text-muted-foreground"
                }`}
              >
                <span
                  className={`relative flex items-center justify-center rounded-full px-4 py-1 ${
                    current ? "bg-secondary" : ""
                  }`}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  {count > 0 ? (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground"
                    >
                      {count > 99 ? "99+" : count}
                    </span>
                  ) : null}
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
