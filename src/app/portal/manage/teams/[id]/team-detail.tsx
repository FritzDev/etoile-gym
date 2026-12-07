"use client";

import { Combobox } from "@base-ui/react/combobox";
import { ChevronDownIcon, UserMinusIcon } from "lucide-react";
import { useId, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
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
import { roleLabels } from "@/lib/core/navigation";
import {
  accountLinkedMessage,
  accountUnlinkedMessage,
  teamRefusalMessage,
} from "@/lib/teams/messages";
import type {
  TeamAccount,
  TeamAccountOption,
  TeamDetail,
} from "@/lib/teams/teams";
import { ListMore, useListPages } from "../../../list-pages";
import { loadTeamAccountsPage } from "../../../list-pages.actions";
import {
  type LinkAccountResult,
  linkAccount,
  type UnlinkAccountResult,
  unlinkAccount,
} from "../actions";

// The team's own screen: who books for it, and a search over the active accounts
// that are not linked yet (docs/DECISIONS.md, 047 and 049). The member list is
// read one page at a time (docs/DECISIONS.md, 044 and 048).
export function TeamDetailScreen({
  team,
  initialAccounts,
  initialNextCursor,
  loadedPages,
  search,
  from,
  accounts,
}: {
  team: Omit<TeamDetail, "accounts">;
  initialAccounts: TeamAccount[];
  initialNextCursor: string | null;
  loadedPages: number;
  search: string;
  // The teams list this screen was opened from, kept through a search and a
  // page so the back link still restores its filters and loaded pages.
  from?: string;
  accounts: TeamAccountOption[];
}) {
  const query = { q: search || undefined, from };
  const href = (page: number) =>
    listHref(`/portal/manage/teams/${team.id}`, query, page);
  const list = useListPages<TeamAccount>({
    initialItems: initialAccounts,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) =>
      loadTeamAccountsPage({
        cursor,
        filters: { teamId: team.id, search },
      }),
    pageHref: href,
    storageKey: `team-accounts:${team.id}:${search}`,
    failedMessage: "La suite des comptes n’a pas pu se charger.",
  });

  return (
    <Section title="Comptes rattachés">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} compte{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichés"}
      </p>
      {list.items.length === 0 ? (
        <p className="text-muted-foreground">
          Aucun compte ne correspond à cette recherche.
        </p>
      ) : (
        <ul className="grid gap-2">
          {list.items.map((account) => (
            <AccountRow key={account.id} team={team} account={account} />
          ))}
        </ul>
      )}
      <ListMore list={list} nextHref={href(list.pages + 1)} />

      {team.deactivated ? (
        <Hint tone="warning">
          Cette équipe est désactivée. Réactivez-la pour rattacher un compte.
        </Hint>
      ) : (
        <AddAccount
          teamId={team.id}
          version={team.version}
          accounts={accounts}
        />
      )}
    </Section>
  );
}

function AccountRow({
  team,
  account,
}: {
  team: Pick<TeamDetail, "id" | "name" | "version">;
  account: TeamAccount;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useLeaveScreen(() => setConfirming(false));

  function fail(message: string) {
    setPending(false);
    closeInTransition(() => setConfirming(false));
    toast.add({ title: message, type: "error" });
  }

  async function unlink() {
    setPending(true);
    let result: UnlinkAccountResult;
    try {
      result = await unlinkAccount({
        teamId: team.id,
        userId: account.id,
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
      closeInTransition(() => {
        setPending(false);
        setConfirming(false);
      });
      toast.add({ title: accountUnlinkedMessage, type: "success" });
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
      data-team-account={account.id}
      className="flex items-start gap-2 rounded-lg border p-3"
    >
      <div className="grid min-w-0 flex-1 gap-1">
        <PersonSummary
          name={account.name}
          personRole={account.role}
          teams={account.teams}
        />
        <span className="break-all text-sm text-muted-foreground">
          {account.email}
        </span>
        {account.deactivated ? (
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
        aria-label={`Retirer ${account.name} de l’équipe`}
      >
        <UserMinusIcon aria-hidden="true" />
      </Button>

      <ConfirmDialog
        open={confirming}
        title="Retirer ce compte de l’équipe ?"
        message="Ce compte ne pourra plus réserver pour cette équipe. Les réservations déjà faites restent inchangées."
        subject={account.name}
        detail={`${account.email} · ${roleLabels[account.role]}`}
        confirmLabel="Retirer le compte"
        tone="danger"
        pending={pending}
        onConfirm={() => void unlink()}
        onCancel={() => setConfirming(false)}
      />
    </li>
  );
}

function AddAccount({
  teamId,
  version,
  accounts,
}: {
  teamId: string;
  version: string;
  accounts: TeamAccountOption[];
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

  async function add(account: { id: string }) {
    if (pending) {
      return;
    }
    setPending(true);
    setQuery("");
    let result: LinkAccountResult;
    try {
      result = await linkAccount({ teamId, userId: account.id, version });
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "linked") {
      setPending(false);
      toast.add({ title: accountLinkedMessage, type: "success" });
    } else if (result.status === "invalid" || result.status === "failed") {
      fail(refusalMessage(result.status));
    } else if (
      result.status === "not-found" ||
      result.status === "stale" ||
      result.status === "team-inactive" ||
      result.status === "account-unavailable" ||
      result.status === "already-linked"
    ) {
      fail(teamRefusalMessage(result.status));
    }
  }

  if (accounts.length === 0) {
    return (
      <div className="grid gap-2">
        <p className="text-sm font-medium">Rattacher un compte</p>
        <Hint>Aucun compte actif ne peut être rattaché pour l’instant.</Hint>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Rattacher un compte</Label>
      <Combobox.Root<TeamAccountOption>
        items={accounts}
        value={null}
        inputValue={query}
        onInputValueChange={(value) => setQuery(value)}
        onValueChange={(account) => {
          if (account) {
            void add(account);
          }
        }}
        filter={(account, value) => {
          const needle = value.trim().toLocaleLowerCase("fr");
          return `${account.name} ${account.email}`
            .toLocaleLowerCase("fr")
            .includes(needle);
        }}
        itemToStringLabel={(account) => `${account.name} — ${account.email}`}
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
            aria-label="Afficher les comptes"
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
                  Aucun compte trouvé.
                </p>
              </Combobox.Empty>
              <Combobox.List className="outline-none">
                {(account: TeamAccountOption) => (
                  <Combobox.Item
                    key={account.id}
                    value={account}
                    className="flex min-h-11 cursor-default flex-col justify-center rounded-md px-2 py-1 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <span className="font-medium break-words">
                      {account.name}
                    </span>
                    <span className="text-muted-foreground break-all">
                      {account.email}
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
