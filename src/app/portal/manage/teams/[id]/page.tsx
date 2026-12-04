import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { teamIdSchema } from "@/lib/teams/team-schemas";
import { findTeam, listLinkableCoaches } from "@/lib/teams/teams";
import { TeamDetailScreen } from "./team-detail";

export const metadata: Metadata = { title: "Équipe" };

export default function TeamPage({
  params,
}: PageProps<"/portal/manage/teams/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Team params={params} />
    </Suspense>
  );
}

async function Team({
  params,
}: Pick<PageProps<"/portal/manage/teams/[id]">, "params">) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below, which are never cached.
  await requireAccess("ADMIN");
  const id = teamIdSchema.safeParse((await params).id);
  if (!id.success) {
    notFound();
  }
  const team = await findTeam(db, id.data);
  if (!team) {
    notFound();
  }
  const coaches = team.deactivated
    ? []
    : await listLinkableCoaches(db, team.id);

  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage/teams" label="Équipes" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold break-words text-primary">
            {team.name}
          </h1>
          <CardDescription>
            {team.deactivated
              ? "Cette équipe est désactivée : elle n’est plus proposée dans le panier."
              : "Les coaches qui réservent pour cette équipe. Tapez une partie d’un nom ou d’une adresse e-mail pour en rattacher un."}
          </CardDescription>
        </CardHeader>
      </Card>

      <TeamDetailScreen key={team.version} team={team} coaches={coaches} />
    </div>
  );
}
