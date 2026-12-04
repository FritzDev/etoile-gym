"use client";

import { Combobox } from "@base-ui/react/combobox";
import { ChevronDownIcon, UserMinusIcon } from "lucide-react";
import { useId, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Hint } from "@/components/hint";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { PersonSummary } from "@/components/person-summary";
import { Section } from "@/components/section";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import { listHref } from "@/lib/core/list-url";
import {
  coachLinkedMessage,
  coachUnlinkedMessage,
  teamRefusalMessage,
} from "@/lib/teams/messages";
import type { TeamCoach, TeamCoachOption, TeamDetail } from "@/lib/teams/teams";
import { ListMore, useListPages } from "../../../list-pages";
import { loadTeamCoachesPage } from "../../../list-pages.actions";
import {
  type LinkCoachResult,
  linkCoach,
  type UnlinkCoachResult,
  unlinkCoach,
} from "../actions";

// The team's own screen: who books for it, and a search over the active coaches
// that are not linked yet (docs/DECISIONS.md, 047). The member list is read one
// page at a time (docs/DECISIONS.md, 044 and 048).
export function TeamDetailScreen({
  team,
  initialCoaches,
  initialNextCursor,
  loadedPages,
  search,
  from,
  coaches,
}: {
  team: Omit<TeamDetail, "coaches">;
  initialCoaches: TeamCoach[];
  initialNextCursor: string | null;
  loadedPages: number;
  search: string;
  // The teams list this screen was opened from, kept through a search and a
  // page so the back link still restores its filters and loaded pages.
  from?: string;
  coaches: TeamCoachOption[];
}) {
  const query = { q: search || undefined, from };
  const href = (page: number) =>
    listHref(`/portal/manage/teams/${team.id}`, query, page);
  const list = useListPages<TeamCoach>({
    initialItems: initialCoaches,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) =>
      loadTeamCoachesPage({
        cursor,
        filters: { teamId: team.id, search },
      }),
    pageHref: href,
    storageKey: `team-coaches:${team.id}:${search}`,
    failedMessage: "La suite des coaches n’a pas pu se charger.",
  });

  return (
    <Section title="Coachs rattachés">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} coach{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichés"}
      </p>
      {list.items.length === 0 ? (
        <p className="text-muted-foreground">
          Aucun coach ne correspond à cette recherche.
        </p>
      ) : (
        <ul className="grid gap-2">
          {list.items.map((coach) => (
            <CoachRow key={coach.id} team={team} coach={coach} />
          ))}
        </ul>
      )}
      <ListMore list={list} nextHref={href(list.pages + 1)} />

      {team.deactivated ? (
        <Hint tone="warning">
          Cette équipe est désactivée. Réactivez-la pour rattacher un coach.
        </Hint>
      ) : (
        <AddCoach teamId={team.id} version={team.version} coaches={coaches} />
      )}
    </Section>
  );
}

function CoachRow({
  team,
  coach,
}: {
  team: Pick<TeamDetail, "id" | "name" | "version">;
  coach: TeamCoach;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useLeaveScreen(() => setConfirming(false));

  function fail(message: string) {
    setPending(false);
    setConfirming(false);
    toast.add({ title: message, type: "error" });
  }

  async function unlink() {
    setPending(true);
    let result: UnlinkCoachResult;
    try {
      result = await unlinkCoach({
        teamId: team.id,
        userId: coach.id,
        version: team.version,
      });
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "unlinked") {
      setPending(false);
      setConfirming(false);
      toast.add({ title: coachUnlinkedMessage, type: "success" });
    } else if (result.status === "invalid" || result.status === "failed") {
      fail(refusalMessage(result.status));
    } else if (
      result.status === "not-found" ||
      result.status === "stale" ||
      result.status === "not-linked"
    ) {
      fail(teamRefusalMessage(result.status));
    }
  }

  return (
    <li
      data-team-coach={coach.id}
      className="flex items-start gap-2 rounded-lg border p-3"
    >
      <div className="grid min-w-0 flex-1 gap-1">
        <PersonSummary
          name={coach.name}
          personRole={coach.role}
          teams={coach.teams}
        />
        <span className="break-all text-sm text-muted-foreground">
          {coach.email}
        </span>
        {coach.deactivated ? (
          <StatusBadge tone="neutral">Compte désactivé</StatusBadge>
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        className="size-11 shrink-0"
        disabled={!hydrated || pending}
        onClick={() => setConfirming(true)}
        aria-label={`Retirer ${coach.name} de l’équipe`}
      >
        <UserMinusIcon aria-hidden="true" />
      </Button>

      <ConfirmDialog
        open={confirming}
        title={`Retirer ${coach.name} de l’équipe « ${team.name} » ?`}
        message="Ce coach ne pourra plus réserver pour cette équipe. Les réservations déjà faites restent inchangées."
        pending={pending}
        onConfirm={() => void unlink()}
        onCancel={() => setConfirming(false)}
      />
    </li>
  );
}

function AddCoach({
  teamId,
  version,
  coaches,
}: {
  teamId: string;
  version: string;
  coaches: TeamCoachOption[];
}) {
  const hydrated = useHydrated();
  const id = useId();
  const helpId = `${id}help`;
  const [pending, setPending] = useState(false);
  const [query, setQuery] = useState("");

  useLeaveScreen(() => setQuery(""));

  function fail(message: string) {
    setPending(false);
    setQuery("");
    toast.add({ title: message, type: "error" });
  }

  async function add(coach: { id: string }) {
    if (pending) {
      return;
    }
    setPending(true);
    setQuery("");
    let result: LinkCoachResult;
    try {
      result = await linkCoach({ teamId, userId: coach.id, version });
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "linked") {
      setPending(false);
      toast.add({ title: coachLinkedMessage, type: "success" });
    } else if (result.status === "invalid" || result.status === "failed") {
      fail(refusalMessage(result.status));
    } else if (
      result.status === "not-found" ||
      result.status === "stale" ||
      result.status === "team-inactive" ||
      result.status === "coach-unavailable" ||
      result.status === "not-coach" ||
      result.status === "already-linked"
    ) {
      fail(teamRefusalMessage(result.status));
    }
  }

  if (coaches.length === 0) {
    return (
      <div className="grid gap-2">
        <p className="text-sm font-medium">Rattacher un coach</p>
        <Hint>Aucun coach actif ne peut être rattaché pour l’instant.</Hint>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Rattacher un coach</Label>
      <Combobox.Root<TeamCoachOption>
        items={coaches}
        value={null}
        inputValue={query}
        onInputValueChange={(value) => setQuery(value)}
        onValueChange={(coach) => {
          if (coach) {
            void add(coach);
          }
        }}
        filter={(coach, value) => {
          const needle = value.trim().toLocaleLowerCase("fr");
          return `${coach.name} ${coach.email}`
            .toLocaleLowerCase("fr")
            .includes(needle);
        }}
        itemToStringLabel={(coach) => `${coach.name} — ${coach.email}`}
        disabled={!hydrated || pending}
      >
        <div className="relative">
          <Combobox.Input
            id={id}
            placeholder="Nom ou adresse e-mail"
            autoComplete="off"
            autoCapitalize="none"
            aria-describedby={helpId}
            className="h-11 w-full min-w-0 rounded-lg border border-input bg-transparent pr-11 pl-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50"
          />
          <Combobox.Trigger
            aria-label="Afficher les coaches"
            disabled={!hydrated || pending}
            className="absolute top-0 right-0 flex h-11 w-11 items-center justify-center rounded-r-lg text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
          >
            <ChevronDownIcon aria-hidden="true" className="size-4" />
          </Combobox.Trigger>
        </div>
        <p id={helpId} role="status" className="text-sm text-muted-foreground">
          {pending
            ? "Rattachement…"
            : "Tapez une partie du nom ou de l’adresse e-mail."}
        </p>

        <Combobox.Portal>
          <Combobox.Positioner
            className="isolate z-50 outline-none"
            sideOffset={4}
          >
            <Combobox.Popup className="z-50 max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
              <Combobox.Empty>
                <p className="p-3 text-sm text-muted-foreground">
                  Aucun coach trouvé.
                </p>
              </Combobox.Empty>
              <Combobox.List className="outline-none">
                {(coach: TeamCoachOption) => (
                  <Combobox.Item
                    key={coach.id}
                    value={coach}
                    className="flex min-h-11 cursor-default flex-col justify-center rounded-md px-2 py-1 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <span className="font-medium break-words">
                      {coach.name}
                    </span>
                    <span className="text-muted-foreground break-all">
                      {coach.email}
                    </span>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
  );
}
