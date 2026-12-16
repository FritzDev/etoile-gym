import { PortalChromeView } from "@/components/shell/portal-chrome-view";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { listActiveTeamsForAccount } from "@/lib/teams/teams";

// Who is signed in, and the teams the account menu shows. Read inside the
// layout's Suspense boundary: the page under it streams on its own.
export async function PortalChrome() {
  const user = await getCurrentUser();
  if (!user) {
    return null;
  }
  const teams = await listActiveTeamsForAccount(db, user.id);
  return <PortalChromeView user={{ ...user, teams }} />;
}
