"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { isManagePath } from "@/lib/core/navigation";

// The shell shown while the session is read. It already takes its final shape:
// on a Gestion address the side menu's own box is reserved, so the page under
// it does not move to the wide column when the chrome streams in. The address
// read sits in its own small boundary, so it holds no page content
// (docs/DECISIONS.md, 055).
export function ShellSkeleton() {
  return (
    <Suspense fallback={<TopBarSkeleton />}>
      <SkeletonForPath />
    </Suspense>
  );
}

function SkeletonForPath() {
  if (!isManagePath(usePathname())) {
    return <TopBarSkeleton />;
  }
  return (
    <>
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-2 lg:hidden">
        <Skeleton className="h-10 w-44 bg-secondary" />
        <Skeleton className="size-11 rounded-full bg-secondary" />
      </div>
      <aside
        aria-hidden="true"
        className="fixed inset-y-0 left-0 z-30 hidden h-dvh w-60 flex-col gap-6 overflow-y-auto border-r border-border bg-background px-4 py-6 lg:flex"
      >
        <Skeleton className="h-10 w-44 bg-secondary" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24 bg-secondary" />
          <Skeleton className="h-10 w-full bg-secondary" />
          <Skeleton className="h-10 w-full bg-secondary" />
          <Skeleton className="h-10 w-full bg-secondary" />
        </div>
      </aside>
    </>
  );
}

function TopBarSkeleton() {
  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto flex h-[72px] max-w-6xl items-center px-4 lg:px-10">
        <Skeleton className="h-10 w-44 bg-secondary" />
      </div>
    </div>
  );
}
