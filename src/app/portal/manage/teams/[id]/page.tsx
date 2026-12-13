import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { ManageCrumb } from "@/components/shell/manage-crumb";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { safeListHref } from "@/lib/core/list-url";
import { parsePageNumber } from "@/lib/core/pagination";
import { readAdminReservationsPages } from "@/lib/reservations/admin-reservations";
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
  const team = await findTeamSummary(db, id.data);
  if (!team) {
    notFound();
  }
  const from = safeListHref(query.from, "/portal/manage/teams");
  // Only when it is a real list address: the plain list needs no parameter.
  const fromParam = from === "/portal/manage/teams" ? undefined : from;
  const pageCount = parsePageNumber(query.p);
  const reservationPageCount = parsePageNumber(query.pr);
  const [page, reservations] = await Promise.all([
    readTeamAccountsPages(db, { teamId: team.id }, pageCount),
    // The team's reservations, most recent first: the existing
    // Reservation_list_team_created_idx serves this order
    // (docs/DECISIONS.md, 044 and 048).
    readAdminReservationsPages(
      db,
      { status: null, search: "", teamId: team.id },
      reservationPageCount,
    ),
  ]);
  const accounts = team.deactivated
    ? []
    : await listLinkableAccounts(db, team.id);
  // The screen belongs to this render: a fresh read mounts a new one.
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-3">
      <ManageCrumb label={team.name} />
      <BackLink href={from} label="Retour aux équipes" />
      <TeamDetailScreen
        listKey={listKey}
        team={team}
        initialAccounts={page.items}
        initialNextCursor={page.nextCursor}
        loadedPages={page.pages}
        from={fromParam}
        accounts={accounts}
        initialReservations={reservations.items}
        initialReservationsNextCursor={reservations.nextCursor}
        loadedReservationPages={reservations.pages}
      />
    </div>
  );
}
