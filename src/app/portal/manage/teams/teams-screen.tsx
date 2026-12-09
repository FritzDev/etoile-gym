"use client";

import {
  ChevronRightIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { InitialsAvatar } from "@/components/initials-avatar";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import { itemHref, listHref } from "@/lib/core/list-url";
import {
  teamReactivatedMessage,
  teamRefusalMessage,
} from "@/lib/teams/messages";
import type { TeamFilters, TeamSummary } from "@/lib/teams/teams";
import { ListMore, useListPages } from "../../list-pages";
import { loadTeamsPage } from "../../list-pages.actions";
import { reactivateTeam } from "./actions";
import { TeamFiltersForm } from "./team-filters";

const base = "/portal/manage/teams";

export function TeamsScreen({
  listKey,
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  active,
}: {
  // A fresh read mounts a new list; the filters stay outside it so a new
  // search or state is read with the render that answers it.
  listKey: string;
  initialItems: TeamSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: TeamFilters;
  active: boolean;
}) {
  return (
    <div className="grid gap-4">
      <div className="lg:hidden">
        <TeamFiltersForm variant="phone" filters={filters} />
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="hidden border-b border-border lg:block">
          <TeamFiltersForm variant="desktop" filters={filters} />
        </div>
        {initialItems.length === 0 ? (
          <EmptyState active={active} />
        ) : (
          <TeamsList
            key={listKey}
            initialItems={initialItems}
            initialNextCursor={initialNextCursor}
            loadedPages={loadedPages}
            filters={filters}
          />
        )}
      </div>
    </div>
  );
}

function TeamsList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
}: {
  initialItems: TeamSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: TeamFilters;
}) {
  const query = {
    q: filters.search || undefined,
    state: filters.state !== "active" ? filters.state : undefined,
  };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<TeamSummary>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) => loadTeamsPage({ cursor, filters }),
    pageHref: href,
    storageKey: `teams:${JSON.stringify(query)}`,
    failedMessage: "La suite des équipes n’a pas pu se charger.",
  });

  return (
    <div>
      <p className="px-4 pt-3 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} équipe{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>
      <ul className="divide-y divide-border">
        {list.items.map((team) => (
          <TeamRow key={team.id} team={team} from={href(list.pages)} />
        ))}
      </ul>
      <div className="grid gap-2 p-4">
        <ListMore list={list} nextHref={href(list.pages + 1)} />
      </div>
    </div>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <div className="grid gap-2 p-6 text-center">
      <p className="font-medium">
        {active
          ? "Aucune équipe ne correspond à cette recherche."
          : "Aucune équipe pour l’instant."}
      </p>
      {active ? (
        <p>
          <Link
            href={base}
            className="inline-flex min-h-11 items-center underline"
          >
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function accountCountLabel(count: number) {
  if (count === 0) {
    return "Aucun compte rattaché.";
  }
  return `${count} compte${count > 1 ? "s" : ""} rattaché${count > 1 ? "s" : ""}.`;
}

function TeamRow({ team, from }: { team: TeamSummary; from: string }) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useLeaveScreen(() => setError(undefined));

  async function reactivate() {
    setPending(true);
    setError(undefined);
    try {
      const result = await reactivateTeam({ teamId: team.id });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      setPending(false);
      if (result.status === "reactivated") {
        toast.add({ title: teamReactivatedMessage, type: "success" });
      } else if (result.status === "invalid" || result.status === "failed") {
        const message = refusalMessage(result.status);
        setError(message);
        toast.add({ title: message, type: "error" });
      } else if (
        result.status === "not-found" ||
        result.status === "not-deactivated"
      ) {
        const message = teamRefusalMessage(result.status);
        setError(message);
        toast.add({ title: message, type: "error" });
      }
    } catch {
      setPending(false);
      const message = refusalMessage("failed");
      setError(message);
      toast.add({ title: message, type: "error" });
    }
  }

  return (
    <li data-team={team.id}>
      <div className="flex items-center gap-1 pr-2">
        <Link
          href={itemHref(base, team.id, from)}
          className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <InitialsAvatar name={team.name} />
          <span className="grid min-w-0 flex-1 gap-1">
            <span className="font-medium break-words text-[14px] text-primary">
              {team.name}
            </span>
            <span className="text-[13px] text-muted-foreground">
              {accountCountLabel(team.accountCount)}
            </span>
            {team.deactivated ? (
              <StatusBadge tone="neutral" className="justify-self-start">
                Désactivée
              </StatusBadge>
            ) : null}
          </span>
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        </Link>
        {team.deactivated ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={!hydrated || pending}
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  className="size-11 shrink-0"
                />
              }
            >
              <MoreHorizontalIcon aria-hidden="true" />
              <span className="sr-only">
                {`Actions pour l’équipe ${team.name}`}
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                className="h-11"
                disabled={pending}
                onClick={() => void reactivate()}
              >
                <RotateCcwIcon aria-hidden="true" />
                Réactiver
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="px-4 pb-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}
