import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { listTeams } from "@/lib/teams/teams";
import { TeamsScreen } from "./teams-screen";

export const metadata: Metadata = { title: "Équipes" };

export default function TeamsPage() {
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Équipes
          </h1>
          <CardDescription>
            Les équipes pour lesquelles les coaches réservent, et les coaches
            rattachés. Ouvrez une équipe pour en rattacher un.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<PageSkeleton />}>
        <Teams />
      </Suspense>
    </div>
  );
}

async function Teams() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const teams = await listTeams(db);
  return <TeamsScreen teams={teams} />;
}
