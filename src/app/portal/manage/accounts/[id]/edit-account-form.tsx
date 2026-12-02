"use client";

import { type FormEvent, useRef, useState } from "react";
import { ConfirmStep } from "@/components/confirm-step";
import { FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import {
  leaveWithoutAccess,
  loadWithMessage,
} from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  type AccountErrors,
  accountFieldErrors,
  accountSchema,
} from "@/lib/accounts/account-schemas";
import type { AccountSummary } from "@/lib/accounts/accounts";
import {
  allLinksNotice,
  allLinksNoticeMs,
  allLinksWarning,
  emailTakenMessage,
  refusalMessage,
} from "@/lib/accounts/messages";
import { AccountFields } from "../account-fields";
import { type UpdateAccountResult, updateAccount } from "../actions";

const savedMessage = "Compte enregistré.";
const accessEndedMessage =
  "Compte enregistré. Ses sessions ouvertes et ses liens en attente sont annulés.";
const ownChangeMessage =
  "Vous allez être déconnecté. Si vous n’êtes plus gestionnaire, vous perdrez l’accès à la gestion.";

type Errors = AccountErrors & { form?: string };
type Details = {
  name: string;
  email: string;
  role: "ADMIN" | "COACH";
  teamIds: string[];
};

export function EditAccountForm({
  account,
  teams,
  isSelf,
  isActiveAdmin,
}: {
  account: Pick<
    AccountSummary,
    "id" | "name" | "email" | "role" | "version" | "teams"
  >;
  // The active teams the form may assign.
  teams: { id: string; name: string }[];
  isSelf: boolean;
  isActiveAdmin: boolean;
}) {
  const hydrated = useHydrated();
  const form = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [confirming, setConfirming] = useState<Details>();

  useLeaveScreen(() => {
    setConfirming(undefined);
    setErrors({});
  });

  function fail(found: Errors, message: string) {
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = accountSchema.safeParse({
      ...Object.fromEntries(formData),
      teamIds: formData.getAll("teamIds"),
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(accountFieldErrors(parsed.error), message);
      return;
    }
    const { email, role } = parsed.data;
    // Either one ends the admin's own session.
    if (isSelf && (email !== account.email || role !== account.role)) {
      setErrors({});
      setConfirming(parsed.data);
      return;
    }
    save(parsed.data);
  }

  async function save(details: Details) {
    setPending(true);
    setErrors({});
    let result: UpdateAccountResult;
    try {
      result = await updateAccount({
        ...details,
        userId: account.id,
        version: account.version,
      });
    } catch {
      setPending(false);
      setConfirming(undefined);
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "updated" && result.signedOut) {
      loadWithMessage("/sign-in", "own-account-changed");
      return;
    }

    setPending(false);
    setConfirming(undefined);
    if (result.status === "updated") {
      const ended = result.accessEnded ? accessEndedMessage : savedMessage;
      toast.add({
        title: result.allLinksCancelled
          ? `${savedMessage} ${allLinksNotice}`
          : ended,
        type: result.allLinksCancelled ? "warning" : "success",
        timeout: result.allLinksCancelled ? allLinksNoticeMs : undefined,
      });
    } else if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "");
    } else if (result.status === "invalid-teams") {
      const message = refusalMessage(result.status);
      fail({ teamIds: message }, message);
    } else if (result.status === "email-taken") {
      const message = emailTakenMessage(result.deactivated);
      fail({ email: message }, message);
    } else if (
      result.status !== "signed-out" &&
      result.status !== "forbidden"
    ) {
      if (result.status === "last-admin") {
        // Shows the account as it still is.
        form.current?.reset();
      }
      const message = refusalMessage(result.status);
      fail({ form: message }, message);
    }
  }

  return (
    <div className="grid gap-4">
      <FormError message={errors.form} />
      <form
        // Filled again whenever the account changes.
        key={account.version}
        ref={form}
        method="post"
        noValidate
        onSubmit={submit}
        // What is about to be confirmed is what the fields show.
        onChange={() => setConfirming(undefined)}
        className="grid gap-4"
      >
        <AccountFields
          defaults={account}
          teams={teams}
          defaultTeamIds={account.teams.map(({ id }) => id)}
          inactiveTeams={account.teams
            .filter((team) => team.deactivated)
            .map(({ id, name }) => ({ id, name }))}
          errors={errors}
        />
        <Hint tone="warning">
          Changer l’adresse e-mail ou le rôle déconnecte la personne et annule
          ses liens en attente.
          {isActiveAdmin
            ? " Retirer le rôle de gestionnaire annule les liens en attente de tous les comptes."
            : null}
        </Hint>
        {confirming ? null : (
          <Button
            type="submit"
            className="h-11 w-full"
            disabled={!hydrated || pending}
          >
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        )}
      </form>
      {confirming ? (
        <ConfirmStep
          message={
            isActiveAdmin && confirming.role !== "ADMIN"
              ? `${ownChangeMessage} ${allLinksWarning}`
              : ownChangeMessage
          }
          pending={pending}
          onConfirm={() => save(confirming)}
          onCancel={() => setConfirming(undefined)}
        />
      ) : null}
    </div>
  );
}
