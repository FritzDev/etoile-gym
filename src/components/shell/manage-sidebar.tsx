"use client";

import { cn } from "cn";
import {
  CalendarDaysIcon,
  ClockIcon,
  LayoutDashboardIcon,
  PaletteIcon,
  ShirtIcon,
  TriangleAlertIcon,
  UsersIcon,
  UsersRoundIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import type { Role } from "@/generated/prisma/enums";
import {
  currentManageItem,
  manageGroups,
  roleLabels,
} from "@/lib/core/navigation";
import { AccountMenu, type AccountUser } from "./account-menu";
import { ShellLogo } from "./shell-logo";

const icons: Record<string, typeof CalendarDaysIcon> = {
  "/portal/manage": LayoutDashboardIcon,
  "/portal/manage/reservations": CalendarDaysIcon,
  "/portal/manage/booking-window": ClockIcon,
  "/portal/manage/losses": TriangleAlertIcon,
  "/portal/manage/catalogue": ShirtIcon,
  "/portal/manage/colours": PaletteIcon,
  "/portal/manage/accounts": UsersIcon,
  "/portal/manage/teams": UsersRoundIcon,
};

// The Gestion side menu on a computer: three groups of pages and the account at
// the bottom (docs/DECISIONS.md, 055). It is not shown on a phone, where the
// hub's own links do the work.
export function ManageSidebar({
  user,
}: {
  user: AccountUser & { role: Role };
}) {
  const pathname = usePathname();

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden h-dvh w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r border-border bg-background px-4 py-6 lg:flex">
      <ShellLogo className="px-2" />

      <nav aria-label="Gestion" className="flex flex-col gap-0.5">
        {manageGroups.map((group) => (
          <div key={group.title} className="flex flex-col gap-0.5">
            <span className="px-3 pt-3.5 pb-1 text-xs font-semibold text-muted-foreground">
              {group.title}
            </span>
            {group.items.map((item) => {
              const current = currentManageItem(pathname, item.href);
              const Icon = icons[item.href] ?? CalendarDaysIcon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={
                    current === "page" ? "page" : current ? "true" : undefined
                  }
                  className={cn(
                    "flex min-h-10 items-center gap-2.5 rounded-[10px] px-3 text-sm",
                    current
                      ? "bg-secondary font-semibold text-primary"
                      : "font-medium text-foreground hover:bg-muted",
                  )}
                >
                  <Icon aria-hidden="true" className="size-[18px] shrink-0" />
                  <span className="flex-1">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="mt-auto grid gap-3 rounded-xl bg-muted p-3">
        <div className="flex items-center gap-2.5">
          <AccountMenu
            user={user}
            className="size-9 text-xs"
            placement="sidebar"
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-[13px] font-semibold">
              {user.name}
            </span>
            <span className="text-xs text-muted-foreground">
              {roleLabels[user.role]}
            </span>
          </span>
        </div>
        <SignOutButton className="w-full justify-start" />
      </div>
    </aside>
  );
}
