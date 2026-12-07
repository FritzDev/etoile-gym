"use client";

import {
  BanIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useId, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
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
import type { TeamFilters, TeamSummary } from "@/lib/teams/teams";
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
    <div className="grid gap-3">
      <AddTeam />

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold text-primary">
            Équipes
          </h2>
          <CardDescription>
            Un compte ne peut réserver que pour les équipes qui lui sont
            rattachées. Ouvrez une équipe pour en rattacher un.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {list.items.length} équipe{list.items.length > 1 ? "s" : ""}
            {list.nextCursor === null ? "" : " affichées"}
          </p>
          {list.items.length === 0 ? (
            <p className="text-muted-foreground">
              {active
                ? "Aucune équipe ne correspond à cette recherche."
                : "Aucune équipe pour l’instant."}
            </p>
          ) : (
            <ul className="grid gap-2">
              {list.items.map((team) => (
                <TeamRow key={team.id} team={team} from={href(list.pages)} />
              ))}
            </ul>
          )}
          <ListMore list={list} nextHref={href(list.pages + 1)} />
        </CardContent>
      </Card>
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
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  useLeaveScreen(() => {
    setOpen(false);
    setErrors({});
  });

  function close() {
    setOpen(false);
    setErrors({});
  }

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
      // The action refreshes the screen: close with that fresh render, so a
      // reader cannot type in the filter below while it is still pending.
      closeInTransition(() => {
        setPending(false);
        close();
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
    <>
      <Button
        type="button"
        className="h-11 w-full"
        disabled={!hydrated}
        onClick={() => setOpen(true)}
      >
        <PlusIcon aria-hidden="true" />
        Ajouter une équipe
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setOpen(true);
            setErrors({});
          } else if (!pending) {
            close();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle équipe</DialogTitle>
            <DialogDescription>
              Le nom sert aux comptes dans le panier. Il est unique, sans tenir
              compte des majuscules ni des accents.
            </DialogDescription>
          </DialogHeader>
          <form
            method="post"
            noValidate
            onSubmit={submit}
            className="grid gap-3"
          >
            <FormError message={errors.form} />
            <div className="grid gap-2">
              <Label htmlFor={nameId}>Nom de l’équipe</Label>
              <Input
                id={nameId}
                name="name"
                autoComplete="off"
                autoCapitalize="sentences"
                maxLength={100}
                className="h-11"
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? nameErrorId : undefined}
              />
              <FieldError id={nameErrorId} message={errors.name} />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="submit"
                className="h-11"
                disabled={!hydrated || pending}
              >
                {pending ? "Création…" : "Créer l’équipe"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={pending}
                onClick={close}
              >
                Annuler
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TeamRow({ team, from }: { team: TeamSummary; from: string }) {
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
      className="flex items-center gap-2 rounded-lg border p-3"
    >
      <div className="min-w-0 flex-1">
        <Link
          href={itemHref(base, team.id, from)}
          className="font-medium break-words text-primary underline-offset-4 hover:underline"
        >
          {team.name}
        </Link>
        <p className="text-sm text-muted-foreground">
          {accountCountLabel(team.accountCount)}
        </p>
        {team.deactivated ? (
          <StatusBadge tone="neutral">Désactivée</StatusBadge>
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
          <span className="sr-only">{`Actions pour l’équipe ${team.name}`}</span>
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
