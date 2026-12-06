import { Suspense } from "react";
import { ReloadOnRestore } from "@/components/reload-on-restore";
import { PortalFrame } from "@/components/shell/portal-shell";
import { ShellSkeleton } from "@/components/shell/shell-skeleton";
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
