import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RoundBackLink } from "@/components/round-back-link";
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
    <Suspense fallback={<PageSkeleton />}>
      <Teams searchParams={searchParams} />
    </Suspense>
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
  // The list belongs to this render: a fresh read mounts a new one.
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-2.5">
        <RoundBackLink
          href="/portal/manage"
          label="Retour à la gestion"
          className="lg:hidden"
        />
        <div className="grid gap-1">
          <h1 className="font-heading text-[26px] font-bold tracking-[-0.01em] text-primary lg:text-[28px]">
            Équipes
          </h1>
          <p className="text-sm text-muted-foreground">
            Un compte ne peut réserver que pour les équipes qui lui sont
            rattachées.
          </p>
        </div>
      </header>

      <TeamsScreen
        listKey={listKey}
        initialItems={page.items}
        initialNextCursor={page.nextCursor}
        loadedPages={page.pages}
        filters={filters}
        active={active}
      />
    </div>
  );
}
