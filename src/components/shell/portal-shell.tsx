import type { ReactNode } from "react";
import { Suspense } from "react";
import { ManageCrumbProvider } from "./manage-crumb";
import { PortalFooter } from "./portal-footer";
import { ShellBreadcrumb } from "./shell-breadcrumb";

// The stable frame around every portal screen. The chrome (the header, the side
// menu and the tab bar) is read from the session inside its own Suspense
// boundary, so the page's own content still streams while it loads. The frame
// itself uses no runtime hook: the Gestion layout is selected by the side menu
// being in the chrome. It does not protect anything: every page checks access
// itself (docs/DECISIONS.md, 024).
export function PortalFrame({
  chrome,
  children,
}: {
  chrome: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="portal-frame min-h-dvh bg-muted">
      {chrome}
      <main className="portal-main">
        <ManageCrumbProvider>
          <Suspense fallback={null}>
            <ShellBreadcrumb />
          </Suspense>
          {children}
        </ManageCrumbProvider>
      </main>
      <Suspense
        fallback={
          <footer className="portal-footer" aria-hidden="true">
            <div className="min-h-11" />
          </footer>
        }
      >
        <PortalFooter />
      </Suspense>
    </div>
  );
}
