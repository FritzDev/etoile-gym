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
import { parseListSearch, parsePageNumber } from "@/lib/core/pagination";
import { teamIdSchema } from "@/lib/teams/team-schemas";
import {
  findTeamSummary,
  listLinkableAccounts,
  readTeamAccountsPages,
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
  const query = await searchParams;
  // The same trim and length limit as every other list, so the page and the
  // action that loads the next one agree on the term.
  const term = parseListSearch(query.q);
  const team = await findTeamSummary(db, id.data);
  if (!team) {
    notFound();
  }
  const from = safeListHref(query.from, "/portal/manage/teams");
  // Only when it is a real list address: the plain list needs no parameter.
  const fromParam = from === "/portal/manage/teams" ? undefined : from;
  const pageCount = parsePageNumber(query.p);
  const page = await readTeamAccountsPages(
    db,
    { teamId: team.id, search: term },
    pageCount,
  );
  const accounts = team.deactivated
    ? []
    : await listLinkableAccounts(db, team.id);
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
              : "Les comptes qui réservent pour cette équipe. Tapez une partie d’un nom ou d’une adresse e-mail pour en rattacher un."}
          </CardDescription>
        </CardHeader>
      </Card>

      <Card size="sm">
        <ListFilterForm
          key={term}
          action={`/portal/manage/teams/${team.id}`}
          search={term}
          searchPlaceholder="Nom ou adresse e-mail"
          preserve={fromParam === undefined ? undefined : { from: fromParam }}
          active={term !== ""}
        />
      </Card>

      <TeamDetailScreen
        key={listKey}
        team={team}
        initialAccounts={page.items}
        initialNextCursor={page.nextCursor}
        loadedPages={page.pages}
        search={term}
        from={fromParam}
        accounts={accounts}
      />
    </div>
  );
}
