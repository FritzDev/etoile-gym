import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Skeleton } from "@/components/ui/skeleton";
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
    <div className="grid gap-4">
      <header className="flex items-start gap-3">
        <span className="lg:hidden">
          <RoundBackLink href="/portal/manage" label="Gestion" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
            Équipes
          </h1>
          <p className="hidden text-sm text-muted-foreground lg:block">
            Un compte ne peut réserver que pour les équipes qui lui sont
            rattachées.
          </p>
        </div>
        <Link
          href="/portal/manage/teams/new"
          aria-label="Ajouter une équipe"
          className="fixed right-5 bottom-24 z-30 flex h-14 items-center gap-2 rounded-[18px] bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-lg hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:static lg:h-11 lg:rounded-xl lg:px-4 lg:text-sm lg:shadow-none"
        >
          <PlusIcon aria-hidden="true" className="size-5 lg:size-4" />
          <span className="lg:hidden">Équipe</span>
          <span className="hidden lg:inline">Ajouter une équipe</span>
        </Link>
      </header>

      <Suspense fallback={<TeamsSkeleton />}>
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
  // The list belongs to this render: a fresh read mounts a new one.
  const listKey = crypto.randomUUID();

  return (
    <TeamsScreen
      listKey={listKey}
      initialItems={page.items}
      initialNextCursor={page.nextCursor}
      loadedPages={page.pages}
      filters={filters}
      active={active}
    />
  );
}

function TeamsSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-12 w-full rounded-[14px] bg-secondary lg:h-11" />
      <div className="flex gap-2">
        {["active", "deactivated", "all"].map((key) => (
          <Skeleton
            key={key}
            className="h-11 w-20 shrink-0 rounded-full bg-secondary"
          />
        ))}
      </div>
      <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border">
        {["one", "two", "three", "four"].map((key) => (
          <div
            key={key}
            className="flex items-center gap-3 bg-card px-4 py-3.5"
          >
            <Skeleton className="size-10 shrink-0 rounded-full bg-secondary" />
            <div className="grid min-w-0 flex-1 gap-2">
              <Skeleton className="h-3.5 w-1/2 rounded-md bg-secondary" />
              <Skeleton className="h-3 w-2/3 rounded-md bg-muted" />
            </div>
            <Skeleton className="h-6 w-20 shrink-0 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
