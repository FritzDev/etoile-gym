"use client";

import { type FormEvent, useRef, useState } from "react";
import { ConfirmStep } from "@/components/confirm-step";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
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
import type { TeamSummary } from "@/lib/teams/teams";
import {
  type CreateTeamResult,
  createTeam,
  deactivateTeam,
  reactivateTeam,
  renameTeam,
} from "./actions";

type Errors = TeamErrors & { form?: string };

export function TeamsScreen({ teams }: { teams: TeamSummary[] }) {
  const active = teams.filter((team) => !team.deactivated);
  const deactivated = teams.filter((team) => team.deactivated);

  return (
    <div className="grid gap-3">
      <NewTeamCard />

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold text-primary">
            Équipes actives
          </h2>
          <CardDescription>
            Un coach ne peut réserver que pour les équipes qui lui sont
            rattachées.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {active.length === 0 ? (
            <p className="text-muted-foreground">
              Aucune équipe active pour l’instant.
            </p>
          ) : (
            <ul className="grid gap-2">
              {active.map((team) => (
                <TeamRow key={team.id} team={team} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {deactivated.length > 0 ? (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold text-primary">
              Équipes désactivées
            </h2>
            <CardDescription>
              Elles ne sont plus proposées, mais les réservations déjà faites
              les gardent.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {deactivated.map((team) => (
                <TeamRow key={team.id} team={team} />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function NewTeamCard() {
  const hydrated = useHydrated();
  const form = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  useLeaveScreen(() => setErrors({}));

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  function apply(result: CreateTeamResult, form: HTMLFormElement) {
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "created") {
      setPending(false);
      form.reset();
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
    const current = event.currentTarget;
    const parsed = teamSchema.safeParse(
      Object.fromEntries(new FormData(current)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(teamFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      apply(await createTeam(parsed.data), current);
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold text-primary">
          Nouvelle équipe
        </h2>
        <CardDescription>
          Le nom sert aux coaches dans le panier. Il est unique, sans tenir
          compte des majuscules ni des accents.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          ref={form}
          method="post"
          noValidate
          onSubmit={submit}
          className="grid gap-3"
        >
          <FormError message={errors.form} />
          <div className="grid gap-2">
            <Label htmlFor="team-name">Nom de l’équipe</Label>
            <Input
              id="team-name"
              name="name"
              autoComplete="off"
              autoCapitalize="sentences"
              maxLength={100}
              className="h-11"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "team-name-error" : undefined}
            />
            <FieldError id="team-name-error" message={errors.name} />
          </div>
          <Button
            type="submit"
            className="h-11 w-full"
            disabled={!hydrated || pending}
          >
            {pending ? "Création…" : "Créer l’équipe"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function TeamRow({ team }: { team: TeamSummary }) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [deactivating, setDeactivating] = useState(false);

  useLeaveScreen(() => {
    setErrors({});
    setDeactivating(false);
  });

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
      setPending(false);
      if (result.status === "renamed") {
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

  async function changeState(deactivated: boolean) {
    setPending(true);
    setErrors({});
    setDeactivating(false);
    try {
      const result = deactivated
        ? await reactivateTeam({ teamId: team.id })
        : await deactivateTeam({ teamId: team.id });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      setPending(false);
      if (result.status === "deactivated") {
        toast.add({ title: teamDeactivatedMessage, type: "warning" });
      } else if (result.status === "reactivated") {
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
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  return (
    <li data-team={team.id} className="grid gap-3 rounded-lg border p-3">
      {/* The name as it is now: the field below edits it. */}
      <p className="font-medium break-words">{team.name}</p>
      <form method="post" noValidate onSubmit={rename} className="grid gap-2">
        <FormError message={errors.form} />
        <div className="grid gap-2">
          <Label htmlFor={`${team.id}-name`}>Nom de l’équipe</Label>
          <Input
            id={`${team.id}-name`}
            name="name"
            defaultValue={team.name}
            autoComplete="off"
            maxLength={100}
            className="h-11"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${team.id}-name-error` : undefined}
          />
          <FieldError id={`${team.id}-name-error`} message={errors.name} />
        </div>
        <p className="text-sm text-muted-foreground">
          {team.coachCount === 0
            ? "Aucun coach rattaché."
            : `${team.coachCount} coach${team.coachCount > 1 ? "s" : ""} rattaché${
                team.coachCount > 1 ? "s" : ""
              }.`}
        </p>
        {deactivating ? (
          <ConfirmStep
            message={
              team.deactivated
                ? `Réactiver l’équipe « ${team.name} » ?`
                : `Désactiver l’équipe « ${team.name} » ? Elle ne sera plus proposée aux coaches ; ses réservations restent.`
            }
            pending={pending}
            onConfirm={() => changeState(team.deactivated)}
            onCancel={() => setDeactivating(false)}
          />
        ) : (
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
              variant={team.deactivated ? "default" : "outline"}
              className="h-11"
              disabled={!hydrated || pending}
              onClick={() => {
                if (team.deactivated) {
                  void changeState(true);
                } else {
                  setDeactivating(true);
                }
              }}
            >
              {team.deactivated ? "Réactiver" : "Désactiver"}
            </Button>
          </div>
        )}
      </form>
    </li>
  );
}
