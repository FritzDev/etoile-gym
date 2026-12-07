"use client";

import {
  ArrowRightIcon,
  BanIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useId, useRef, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { ListFilterForm } from "@/components/list-filter-form";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import { itemHref, listHref } from "@/lib/core/list-url";
import { initialsFor } from "@/lib/core/people";
import {
  teamDeactivatedMessage,
  teamNameTakenMessage,
  teamReactivatedMessage,
  teamRefusalMessage,
} from "@/lib/teams/messages";
import {
  type TeamErrors,
  teamFieldErrors,
  teamSchema,
} from "@/lib/teams/team-schemas";
import type {
  TeamAccountLink,
  TeamFilters,
  TeamSummary,
} from "@/lib/teams/teams";
import { ListMore, useListPages } from "../../list-pages";
import { loadTeamsPage } from "../../list-pages.actions";
import {
  type CreateTeamResult,
  createTeam,
  deactivateTeam,
  reactivateTeam,
  renameTeam,
} from "./actions";

type Errors = TeamErrors & { form?: string };

const base = "/portal/manage/teams";

export function TeamsScreen({
  listKey,
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  active,
}: {
  // A fresh read mounts a new list; the add form sits outside it so a refresh
  // after a card's action keeps a name being typed.
  listKey: string;
  initialItems: TeamSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: TeamFilters;
  active: boolean;
}) {
  return (
    <div className="grid gap-4">
      <AddTeam />

      <div className="grid gap-3 rounded-2xl border border-border bg-card p-3">
        <ListFilterForm
          key={JSON.stringify(filters)}
          action={base}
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
      </div>

      <TeamsList
        key={listKey}
        initialItems={initialItems}
        initialNextCursor={initialNextCursor}
        loadedPages={loadedPages}
        filters={filters}
        active={active}
      />
    </div>
  );
}

function TeamsList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  active,
}: {
  initialItems: TeamSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: TeamFilters;
  active: boolean;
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
    <section className="grid gap-3" aria-label="Équipes">
      <p className="text-[13px] text-muted-foreground" aria-live="polite">
        {list.items.length} équipe{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>
      {list.items.length === 0 ? (
        <EmptyState active={active} />
      ) : (
        <ul className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.items.map((team) => (
            <TeamCard key={team.id} team={team} from={href(list.pages)} />
          ))}
        </ul>
      )}
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </section>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <div className="grid gap-1 rounded-2xl border border-border bg-card p-6 text-center">
      <p className="font-medium">
        {active
          ? "Aucune équipe ne correspond à cette recherche."
          : "Aucune équipe pour l’instant."}
      </p>
      {active ? (
        <p>
          <Link href={base} className="text-sm underline">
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

function AddTeam() {
  const hydrated = useHydrated();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  useLeaveScreen(() => setErrors({}));

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  function apply(result: CreateTeamResult) {
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "created") {
      // The action refreshes the screen: reset with that fresh render, so a
      // reader cannot type while the previous list is still shown.
      closeInTransition(() => {
        setPending(false);
        formRef.current?.reset();
      });
      toast.add({ title: "Équipe créée.", type: "success" });
    } else if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "");
    } else if (result.status === "name-taken") {
      const message = teamNameTakenMessage(result.deactivated);
      fail({ name: message }, message);
    } else if (result.status === "invalid" || result.status === "failed") {
      const message = refusalMessage(result.status);
      fail({ form: message }, message);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = teamSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(teamFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      apply(await createTeam(parsed.data));
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  const nameId = `${id}new-name`;
  const nameErrorId = `${nameId}-error`;

  return (
    <form
      ref={formRef}
      method="post"
      noValidate
      onSubmit={submit}
      aria-busy={pending}
      className="grid gap-2"
    >
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-1.5">
        <Label htmlFor={nameId} className="sr-only">
          Nom de la nouvelle équipe
        </Label>
        <Input
          id={nameId}
          name="name"
          placeholder="Nouvelle équipe"
          autoComplete="off"
          autoCapitalize="sentences"
          maxLength={100}
          disabled={!hydrated || pending}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? nameErrorId : undefined}
          className="h-11 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0"
        />
        <Button
          type="submit"
          aria-label="Ajouter l’équipe"
          className="h-11 shrink-0 px-4"
          disabled={!hydrated || pending}
        >
          <PlusIcon aria-hidden="true" />
          {pending ? (
            "Ajout…"
          ) : (
            <>
              <span className="lg:hidden">Ajouter</span>
              <span className="hidden lg:inline">Ajouter l’équipe</span>
            </>
          )}
        </Button>
      </div>
      <FieldError id={nameErrorId} message={errors.name} />
      <FormError message={errors.form} />
    </form>
  );
}

function TeamCard({ team, from }: { team: TeamSummary; from: string }) {
  const hydrated = useHydrated();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useLeaveScreen(() => {
    setErrors({});
    setEditing(false);
    setConfirming(false);
  });

  function edit(next: boolean) {
    if (!next && pending) {
      return;
    }
    setEditing(next);
    setErrors({});
  }

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = teamSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(teamFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      const result = await renameTeam({
        teamId: team.id,
        name: parsed.data.name,
      });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "renamed") {
        closeInTransition(() => {
          setPending(false);
          setEditing(false);
        });
        toast.add({ title: "Équipe enregistrée.", type: "success" });
      } else if (result.status === "invalid-fields") {
        fail(result.errors, Object.values(result.errors)[0] ?? "");
      } else if (result.status === "name-taken") {
        const message = teamNameTakenMessage(result.deactivated);
        fail({ name: message }, message);
      } else if (result.status === "not-found") {
        const message = teamRefusalMessage(result.status);
        fail({ form: message }, message);
      } else if (result.status === "invalid" || result.status === "failed") {
        const message = refusalMessage(result.status);
        fail({ form: message }, message);
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  async function changeState(reactivate: boolean) {
    setPending(true);
    setErrors({});
    try {
      const result = reactivate
        ? await reactivateTeam({ teamId: team.id })
        : await deactivateTeam({ teamId: team.id });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "deactivated") {
        closeInTransition(() => {
          setPending(false);
          setConfirming(false);
        });
        toast.add({ title: teamDeactivatedMessage, type: "warning" });
      } else if (result.status === "reactivated") {
        closeInTransition(() => {
          setPending(false);
          setConfirming(false);
        });
        toast.add({ title: teamReactivatedMessage, type: "success" });
      } else if (
        result.status === "invalid" ||
        result.status === "failed" ||
        result.status === "not-found" ||
        result.status === "already-deactivated" ||
        result.status === "not-deactivated"
      ) {
        const message =
          result.status === "invalid" || result.status === "failed"
            ? refusalMessage(result.status)
            : teamRefusalMessage(result.status);
        fail({ form: message }, message);
        closeInTransition(() => setConfirming(false));
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      closeInTransition(() => setConfirming(false));
    }
  }

  const nameId = `${id}name`;
  const nameErrorId = `${nameId}-error`;

  return (
    <li
      data-team={team.id}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 gap-1">
          <h2 className="min-w-0">
            <Link
              href={itemHref(base, team.id, from)}
              className="inline-flex items-center gap-1.5 font-heading text-[17px] font-semibold break-words text-primary underline-offset-4 hover:underline"
            >
              {team.name}
              <ArrowRightIcon
                aria-hidden="true"
                className="hidden size-4 shrink-0 text-muted-foreground lg:block"
              />
            </Link>
          </h2>
          <p className="text-[13px] text-muted-foreground">
            {accountCountLabel(team.accountCount)}
          </p>
          {team.deactivated ? (
            <StatusBadge tone="neutral" className="mt-1 self-start">
              Désactivée
            </StatusBadge>
          ) : null}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={!hydrated}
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
            <DropdownMenuItem className="h-11" onClick={() => setEditing(true)}>
              <PencilIcon aria-hidden="true" />
              Modifier
            </DropdownMenuItem>
            {team.deactivated ? (
              <DropdownMenuItem
                className="h-11"
                onClick={() => void changeState(true)}
              >
                <RotateCcwIcon aria-hidden="true" />
                Réactiver
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                variant="destructive"
                className="h-11"
                onClick={() => setConfirming(true)}
              >
                <BanIcon aria-hidden="true" />
                Désactiver
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <TeamAccounts accounts={team.accounts} />

      <Dialog open={editing} onOpenChange={edit}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-words">Modifier l’équipe</DialogTitle>
            <DialogDescription>
              Le nom sert aux comptes dans le panier. Il est unique, sans tenir
              compte des majuscules ni des accents.
            </DialogDescription>
          </DialogHeader>
          <form
            method="post"
            noValidate
            onSubmit={rename}
            className="grid gap-3"
          >
            <FormError message={errors.form} />
            <div className="grid gap-2">
              <Label htmlFor={nameId}>Nom de l’équipe</Label>
              <Input
                id={nameId}
                name="name"
                defaultValue={team.name}
                autoComplete="off"
                maxLength={100}
                className="h-11"
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? nameErrorId : undefined}
              />
              <FieldError id={nameErrorId} message={errors.name} />
            </div>
            <p className="text-sm text-muted-foreground">
              {accountCountLabel(team.accountCount)}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="submit"
                className="h-11"
                disabled={!hydrated || pending}
              >
                {pending ? "Enregistrement…" : "Enregistrer"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={pending}
                onClick={() => edit(false)}
              >
                Annuler
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirming}
        title="Désactiver cette équipe ?"
        message="Elle ne sera plus proposée dans le panier. Ses réservations restent inchangées."
        subject={team.name}
        detail={accountCountLabel(team.accountCount)}
        confirmLabel="Désactiver l’équipe"
        tone="danger"
        pending={pending}
        onConfirm={() => void changeState(false)}
        onCancel={() => setConfirming(false)}
      />
    </li>
  );
}

function TeamAccounts({ accounts }: { accounts: TeamAccountLink[] }) {
  if (accounts.length === 0) {
    return (
      <p className="rounded-[10px] bg-muted px-2.5 py-2 text-sm text-muted-foreground">
        Aucun compte rattaché.
      </p>
    );
  }

  return (
    <ul className="grid gap-1.5">
      {accounts.map((account) => (
        <li
          key={account.id}
          className="flex min-h-11 items-center gap-2.5 rounded-[10px] bg-muted px-2.5 py-1.5"
        >
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-primary"
          >
            {initialsFor(account.name)}
          </span>
          <span className="min-w-0 flex-1 text-sm break-words">
            {account.name}
          </span>
        </li>
      ))}
    </ul>
  );
}
