"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { currentNavItem, type NavItem } from "@/lib/core/navigation";

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Menu principal" className="min-w-0">
      {/* Scrolls sideways, inside itself, once there are many apps. */}
      <ul className="flex gap-1 overflow-x-auto pb-2">
        {items.map((item) => {
          const current = currentNavItem(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={
                  current === "page" ? "page" : current ? "true" : undefined
                }
                className={cn(
                  "flex h-11 items-center rounded-lg px-4 text-sm font-medium whitespace-nowrap",
                  current
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-secondary",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
