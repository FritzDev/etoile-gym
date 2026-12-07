"use client";

import { LinkIcon } from "lucide-react";
import { useId, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  type LinkKind,
  linkNames,
  refusalMessage,
} from "@/lib/accounts/messages";
import { type CreateLinkResult, createLink } from "../actions";
import { LinkPanel } from "../link-panel";
import { useNewLink } from "../use-new-link";

const createdMessage = "Nouveau lien créé.";
const createdUnseenMessage =
  "Nouveau lien créé, mais il n’a pas été affiché. Créez-en un autre.";
const replaceMessage = "Le lien en attente ne fonctionnera plus.";

const explanations: Record<LinkKind, string> = {
  activation: "Il permet à la personne de choisir son premier mot de passe.",
  reset:
    "Pour un mot de passe oublié. L’ancien mot de passe et les sessions restent valables tant que le lien n’a pas servi.",
};

export function LinkSection({
  userId,
  name,
  kind,
  status,
  replacesLink,
}: {
  userId: string;
  name: string;
  kind: LinkKind;
  // The unused link already there, if any, and when it expires.
  status: string | null;
  // Whether a link that still works would be cancelled.
  replacesLink: boolean;
}) {
  const titleId = useId();
  const hydrated = useHydrated();
  const { link, awaitLink, forget } = useNewLink();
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

  async function create() {
    const showLink = awaitLink();
    setPending(true);
    setError(undefined);
    let result: CreateLinkResult;
    try {
      result = await createLink({ userId });
    } catch {
      setPending(false);
      closeInTransition(() => setConfirming(false));
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    closeInTransition(() => {
      setPending(false);
      setConfirming(false);
    });
    if (result.status === "issued") {
      const shown = showLink(result.link);
      toast.add({
        title: shown ? createdMessage : createdUnseenMessage,
        type: shown ? "success" : "warning",
      });
    } else if (
      result.status !== "signed-out" &&
      result.status !== "forbidden"
    ) {
      fail(refusalMessage(result.status));
    }
  }

  if (link) {
    return <LinkPanel link={link} name={name} onDone={forget} />;
  }

  return (
    <section
      aria-labelledby={titleId}
      className="grid gap-3 rounded-2xl border-2 border-brand bg-card p-4 lg:p-5"
    >
      <h2
        id={titleId}
        className="font-heading text-[15px] font-semibold text-primary lg:text-base"
      >
        Lien pour le mot de passe
      </h2>
      <Hint>{explanations[kind]}</Hint>
      {status ? (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {status}
        </p>
      ) : null}
      <FormError message={error} />
      <Button
        className="h-12 w-full"
        disabled={!hydrated || pending}
        onClick={replacesLink ? () => setConfirming(true) : create}
      >
        <LinkIcon aria-hidden="true" />
        {pending ? "Création…" : `Créer un ${linkNames[kind].toLowerCase()}`}
      </Button>

      <ConfirmDialog
        open={confirming}
        title="Remplacer le lien en attente ?"
        message={replaceMessage}
        subject={name}
        detail={linkNames[kind]}
        confirmLabel="Créer le lien"
        cancelLabel="Annuler"
        pending={pending}
        onConfirm={create}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}
