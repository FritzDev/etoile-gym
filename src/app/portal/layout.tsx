import { Suspense } from "react";
import { ReloadOnRestore } from "@/components/reload-on-restore";
import { PortalFrame } from "@/components/shell/portal-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { PortalChrome } from "./chrome";

// This layout does not protect the pages under it: layouts are not rendered
// again on each navigation. Every page calls requireAccess() itself
// (docs/DECISIONS.md, 024). It only reads who is signed in to draw the shell.
export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <>
      <ReloadOnRestore />
      <PortalFrame
        chrome={
          <Suspense fallback={<ShellSkeleton />}>
            <PortalChrome />
          </Suspense>
        }
      >
        {children}
      </PortalFrame>
    </>
  );
}

function ShellSkeleton() {
  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto flex h-[72px] max-w-6xl items-center px-4 lg:px-10">
        <Skeleton className="h-10 w-44 bg-secondary" />
      </div>
    </div>
  );
}
