"use client";

import { useId, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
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
import type { Role } from "@/generated/prisma/enums";
import {
  accountReactivatedMessage,
  allLinksNotice,
  allLinksNoticeMs,
  allLinksWarning,
  refusalMessage,
} from "@/lib/accounts/messages";
import { roleLabels } from "@/lib/core/navigation";
import { deactivateAccount, reactivateAccount } from "../actions";

const deactivatedMessage = "Compte désactivé.";
const ownDeactivationMessage =
  "Vous serez déconnecté et vous perdrez l’accès. Seul un autre gestionnaire pourra réactiver votre compte.";

// Deactivates or reactivates an account. Accounts are never deleted.
export function AccessSection({
  userId,
  name,
  email,
  role,
  deactivated,
  isSelf,
  isActiveAdmin,
}: {
  userId: string;
  name: string;
  email: string;
  role: Role;
  deactivated: boolean;
  isSelf: boolean;
  isActiveAdmin: boolean;
}) {
  const titleId = useId();
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();

  useLeaveScreen(() => {
    setConfirming(false);
    setError(undefined);
  });

  function fail(message: string) {
    setError(message);
    toast.add({ title: message, type: "error" });
  }

  async function run(
    action: typeof deactivateAccount | typeof reactivateAccount,
  ) {
    setPending(true);
    setError(undefined);
    let result: Awaited<ReturnType<typeof action>>;
    try {
      result = await action({ userId });
    } catch {
      setPending(false);
      closeInTransition(() => setConfirming(false));
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "deactivated" && result.signedOut) {
      loadWithMessage("/sign-in", "own-account-deactivated");
      return;
    }

    closeInTransition(() => {
      setPending(false);
      setConfirming(false);
    });
    if (result.status === "deactivated") {
      toast.add(
        result.allLinksCancelled
          ? {
              title: `${deactivatedMessage} ${allLinksNotice}`,
              type: "warning",
              timeout: allLinksNoticeMs,
            }
          : { title: deactivatedMessage, type: "success" },
      );
    } else if (result.status === "reactivated") {
      toast.add({ title: accountReactivatedMessage, type: "success" });
    } else if (
      result.status !== "signed-out" &&
      result.status !== "forbidden"
    ) {
      fail(refusalMessage(result.status));
    }
  }

  const warning = isSelf
    ? ownDeactivationMessage
    : `${name} ne pourra plus se connecter. Ses sessions, ses liens et son mot de passe seront supprimés.`;

  return (
    <section
      aria-labelledby={titleId}
      className={`grid gap-3 rounded-2xl border bg-card p-4 lg:p-5 ${
        deactivated ? "border-border" : "border-status-danger-border"
      }`}
    >
      <h2
        id={titleId}
        className="font-heading text-[15px] font-semibold text-primary lg:text-base"
      >
        Accès
      </h2>
      <FormError message={error} />

      {deactivated ? (
        <>
          <Hint>
            Ce compte ne peut pas se connecter. Après la réactivation, créez un
            lien pour que la personne choisisse un nouveau mot de passe.
          </Hint>
          <Button
            className="h-12 w-full lg:w-fit"
            disabled={!hydrated || pending}
            onClick={() => run(reactivateAccount)}
          >
            {pending ? "Réactivation…" : "Réactiver le compte"}
          </Button>
        </>
      ) : (
        <>
          <Hint tone="warning">
            Le désactiver met fin à ses sessions et à ses liens en attente. Un
            compte désactivé ne peut plus se connecter, et il n’est pas
            supprimé.
          </Hint>
          {/* Red text on white: the pale red fill is too light for small text. */}
          <Button
            variant="outline"
            className="h-12 w-full border-status-danger-border text-status-danger-foreground hover:text-status-danger-foreground lg:w-fit"
            disabled={!hydrated || pending}
            onClick={() => setConfirming(true)}
          >
            Désactiver le compte
          </Button>
        </>
      )}

      <ConfirmDialog
        open={confirming}
        title="Désactiver ce compte ?"
        message={isActiveAdmin ? `${warning} ${allLinksWarning}` : warning}
        subject={name}
        detail={`${email} · ${roleLabels[role]}`}
        confirmLabel="Désactiver le compte"
        tone="danger"
        pending={pending}
        onConfirm={() => run(deactivateAccount)}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}
