"use client";

import { AccountMenu, type AccountUser } from "./account-menu";
import { ShellLogo } from "./shell-logo";

// The phone's header under Gestion: the logo and the account avatar above the
// page, which brings its own title and back button. On a computer the side menu
// takes this role.
export function MobileHeader({ user }: { user: AccountUser }) {
  return (
    <header className="flex items-center justify-between gap-3 px-5 pt-5 pb-2 lg:hidden">
      <ShellLogo />
      <AccountMenu user={user} className="bg-background" />
    </header>
  );
}
