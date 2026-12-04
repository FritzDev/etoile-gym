import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { safeListHref } from "@/lib/core/list-url";
import { parsePageNumber } from "@/lib/core/pagination";
import { teamIdSchema } from "@/lib/teams/team-schemas";
import {
  findTeamSummary,
  listLinkableCoaches,
  readTeamCoachesPages,
} from "@/lib/teams/teams";
import { TeamDetailScreen } from "./team-detail";

export const metadata: Metadata = { title: "Équipe" };

export default function TeamPage({
  params,
  searchParams,
}: PageProps<"/portal/manage/teams/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Team params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Team({
  params,
  searchParams,
}: Pick<PageProps<"/portal/manage/teams/[id]">, "params" | "searchParams">) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below, which are never cached.
  await requireAccess("ADMIN");
  const id = teamIdSchema.safeParse((await params).id);
  if (!id.success) {
    notFound();
  }
  const search = (await searchParams).q;
  const term = Array.isArray(search) ? search[0] : (search ?? "");
  const team = await findTeamSummary(db, id.data);
  if (!team) {
    notFound();
  }
  const from = safeListHref((await searchParams).from, "/portal/manage/teams");
  const pageCount = parsePageNumber((await searchParams).p);
  const page = await readTeamCoachesPages(
    db,
    { teamId: team.id, search: term },
    pageCount,
  );
  const coaches = team.deactivated
    ? []
    : await listLinkableCoaches(db, team.id);
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-3">
      <BackLink href={from} label="Équipes" />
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

      <Card size="sm">
        <ListFilterForm
          key={term}
          action={`/portal/manage/teams/${team.id}`}
          search={term}
          searchPlaceholder="Nom ou adresse e-mail"
          active={term !== ""}
        />
      </Card>

      <TeamDetailScreen
        key={listKey}
        team={team}
        initialCoaches={page.items}
        initialNextCursor={page.nextCursor}
        loadedPages={page.pages}
        search={term}
        coaches={coaches}
      />
    </div>
  );
}
