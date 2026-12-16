import { getCurrentUser } from "@/lib/auth/session";
import { BreadcrumbTrail } from "./breadcrumb-trail";

// The Gestion trail on a computer. It only exists for the chrome that can show
// it: a coach who types a Gestion address gets the refused page with no trail,
// because the menu must not offer what the page refuses (docs/DECISIONS.md,
// 055). The session read is inside its own boundary, so the page streams on.
export async function ShellBreadcrumb() {
  const user = await getCurrentUser();
  return <BreadcrumbTrail role={user?.role ?? null} />;
}
