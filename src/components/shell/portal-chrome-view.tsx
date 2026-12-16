"use client";

import { usePathname } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { isManagePath, showsTabBar } from "@/lib/core/navigation";
import type { AccountUser } from "./account-menu";
import { CoachTabBar } from "./coach-tab-bar";
import { CoachTopBar } from "./coach-top-bar";
import { ManageSidebar } from "./manage-sidebar";
import { MobileHeader } from "./mobile-header";

export type ShellUser = AccountUser & { role: Role };

// What the session draws: the coach top bar or the Gestion side menu on a
// computer, and the four tabs on a phone. A coach who types a Gestion address
// gets the page's not-found, never the Gestion chrome: the menu must not offer
// what the page refuses.
export function PortalChromeView({ user }: { user: ShellUser }) {
  const pathname = usePathname();
  const manage = isManagePath(pathname) && user.role === "ADMIN";
  const tabBar = showsTabBar(pathname) && (!isManagePath(pathname) || manage);

  return (
    <>
      {manage ? (
        <>
          <MobileHeader user={user} />
          <ManageSidebar user={user} />
        </>
      ) : (
        <CoachTopBar user={user} />
      )}
      {tabBar ? <CoachTabBar userId={user.id} role={user.role} /> : null}
    </>
  );
}
