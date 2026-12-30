"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useId, useRef, useState } from "react";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import { teamNameTakenMessage } from "@/lib/teams/messages";
import {
  type TeamErrors,
  teamFieldErrors,
  teamSchema,
} from "@/lib/teams/team-schemas";
import { createTeam } from "../actions";

type Errors = TeamErrors & { form?: string };

const createdMessage = "Équipe créée.";

export function NewTeamForm() {
  const hydrated = useHydrated();
  const router = useRouter();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  // Remounting the field after a reset empties it.
  const [fieldKey, setFieldKey] = useState(0);
  // How many times this screen has been left since the submit: a late answer
  // must not move an admin who went elsewhere (docs/lessons-learned.md, L62).
  const departures = useRef(0);
  // A creation has answered, so the page kept, hidden, with the team in it
  // must start again when it is left. A creation still running keeps the form
  // locked: leaving does not unlock a page the next visit could submit twice.
  const created = useRef(false);

  // Next.js keeps this page, hidden, with its state. The uncontrolled field is
  // remounted by its key, never reset through a form ref: React detaches host
  // refs while the page is hidden.
  function startAgain() {
    setFieldKey((key) => key + 1);
    setErrors({});
  }

  useLeaveScreen(() => {
    departures.current += 1;
    setErrors({});
    if (!created.current) {
      return;
    }
    created.current = false;
    startAgain();
    setPending(false);
  });

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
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
    // The screen the admin sees when the action answers.
    const shown = departures.current;
    try {
      const result = await createTeam(parsed.data);
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "created") {
        toast.add({ title: createdMessage, type: "success" });
        if (departures.current === shown) {
          // Ready for the next team once this page is left; `pending` stays on
          // until then, so a second tap cannot answer « name taken ».
          created.current = true;
          // The team's own screen, where its accounts and reservations are.
          router.push(`/portal/manage/teams/${result.teamId}`);
          return;
        }
        // The admin left while the team was created: do not move them, and
        // start the hidden page again here, since its own leave has already
        // run.
        startAgain();
        setPending(false);
      } else if (result.status === "invalid-fields") {
        fail(result.errors, Object.values(result.errors)[0] ?? "");
      } else if (result.status === "name-taken") {
        const message = teamNameTakenMessage(result.deactivated);
        fail({ name: message }, message);
      } else if (result.status === "invalid" || result.status === "failed") {
        const message = refusalMessage(result.status);
        fail({ form: message }, message);
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  const nameId = `${id}name`;
  const nameErrorId = `${nameId}-error`;

  return (
    // method="post": if the browser ever sends this form itself, what was typed
    // must not end up in the address and in server logs.
    <form method="post" noValidate onSubmit={submit} className="grid gap-4">
      <FormError message={errors.form} />
      <div key={fieldKey} className="grid gap-2">
        <Label htmlFor={nameId}>Nom de l’équipe</Label>
        <Input
          id={nameId}
          name="name"
          placeholder="Poussines"
          autoComplete="off"
          autoCapitalize="sentences"
          maxLength={100}
          disabled={!hydrated || pending}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? nameErrorId : undefined}
          className="h-11"
        />
        <FieldError id={nameErrorId} message={errors.name} />
      </div>
      <p className="text-sm text-muted-foreground">
        Le nom est unique, sans tenir compte des majuscules ni des accents.
      </p>
      <Button
        type="submit"
        className="h-12 w-full"
        disabled={!hydrated || pending}
      >
        {pending ? "Création…" : "Créer l’équipe"}
      </Button>
    </form>
  );
}
