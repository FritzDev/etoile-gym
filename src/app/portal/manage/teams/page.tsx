import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import {
  hasActiveTeamFilters,
  parseTeamFilters,
  readTeamsPages,
} from "@/lib/teams/teams";
import { TeamsScreen } from "./teams-screen";

export const metadata: Metadata = { title: "Équipes" };

export default function TeamsPage({
  searchParams,
}: PageProps<"/portal/manage/teams">) {
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Équipes
          </h1>
          <CardDescription>
            Les équipes pour lesquelles les comptes réservent, et les comptes
            rattachés. Ouvrez une équipe pour en rattacher un.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<PageSkeleton />}>
        <Teams searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Teams({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/teams">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseTeamFilters(params);
  const pageCount = parsePageNumber(params.p);
  const page = await readTeamsPages(db, filters, pageCount);
  const active = hasActiveTeamFilters(filters);
  const listKey = crypto.randomUUID();

  return (
    <Card size="sm">
      <CardContent className="grid gap-3">
        <ListFilterForm
          key={JSON.stringify(filters)}
          action="/portal/manage/teams"
          search={filters.search}
          searchPlaceholder="Nom de l’équipe"
          selects={[
            {
              name: "state",
              label: "Statut",
              value: filters.state === "active" ? "" : filters.state,
              options: [
                { value: "", label: "Actives" },
                { value: "deactivated", label: "Désactivées" },
                { value: "all", label: "Toutes" },
              ],
            },
          ]}
          active={active}
        />
        <TeamsScreen
          key={listKey}
          initialItems={page.items}
          initialNextCursor={page.nextCursor}
          loadedPages={page.pages}
          filters={filters}
          active={active}
        />
      </CardContent>
    </Card>
  );
}
