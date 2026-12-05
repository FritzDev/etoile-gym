import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import clubLogo from "@/assets/club-logo-small.svg";
import { NavLinks } from "@/components/nav-links";
import { ReloadOnRestore } from "@/components/reload-on-restore";
import { SignOutButton } from "@/components/sign-out-button";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { navItemsFor, roleLabels } from "@/lib/core/navigation";

// This layout does not protect the pages under it: layouts are not rendered
// again on each navigation. Every page calls requireAccess() itself.
export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <div className="min-h-dvh bg-muted">
      <ReloadOnRestore />
      <header className="border-b-4 border-brand bg-background">
        <div className="mx-auto grid max-w-3xl gap-2 px-4 pt-3">
          <Link href="/portal" className="flex w-fit items-center gap-2">
            {/* Decorative: the name is written next to it. The lettering inside
                the logo is too small to read at this size. */}
            <Image src={clubLogo} alt="" width={64} height={64} preload />
            <span>
              <span className="block font-heading text-xl font-semibold text-primary">
                Etoile Gym
              </span>
              <span className="block text-sm text-muted-foreground">
                Espace comité
              </span>
            </span>
          </Link>
          <Suspense fallback={<MenuSkeleton />}>
            <PortalMenu />
          </Suspense>
        </div>
      </header>
      {/* Room below the last button: a toast covers the bottom of the screen for
          a few seconds, and the page must be able to scroll clear of it. */}
      <main className="mx-auto max-w-3xl p-4 pb-40">{children}</main>
    </div>
  );
}

async function PortalMenu() {
  const user = await getCurrentUser();
  if (!user) {
    // The page redirects to sign-in.
    return null;
  }
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm">
          <span className="block truncate font-medium">{user.name}</span>
          <span className="block text-muted-foreground">
            {roleLabels[user.role]}
          </span>
        </p>
        <SignOutButton />
      </div>
      <NavLinks items={navItemsFor(user.role)} />
    </>
  );
}

function MenuSkeleton() {
  return (
    <div className="grid gap-2 pb-2">
      <Skeleton className="h-11 w-full bg-secondary" />
      <Skeleton className="h-11 w-40 bg-secondary" />
    </div>
  );
}
