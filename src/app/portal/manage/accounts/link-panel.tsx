"use client";

import { CopyIcon, Share2Icon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { linkNames } from "@/lib/accounts/messages";
import { formatDateTime } from "@/lib/core/dates";
import type { NewLink } from "./actions";

const copiedMessage = "Lien copié.";
const copyFailedMessage =
  "La copie n’a pas fonctionné. Sélectionnez le lien et copiez-le.";
const sharedMessage = "Lien partagé.";
const shareFailedMessage = "Le partage n’a pas fonctionné. Copiez le lien.";

// Shows a link that has just been created: the only time it can be seen. Only
// rendered in the browser, after an action.
export function LinkPanel({
  link,
  name,
  onDone,
}: {
  link: NewLink;
  name: string;
  onDone: () => void;
}) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string>();
  // Not every browser has a share menu, such as Firefox on a computer.
  const canShare = typeof navigator.share === "function";

  // On a phone, the panel can appear below what is on screen.
  useEffect(() => title.current?.focus(), []);

  function fail(message: string) {
    setError(message);
    toast.add({ title: message, type: "error" });
  }

  function succeed(message: string) {
    setError(undefined);
    toast.add({ title: message, type: "success" });
  }

  async function copy() {
    try {
      // Missing outside https:// and localhost: that fails here too.
      await navigator.clipboard.writeText(link.url);
      succeed(copiedMessage);
    } catch {
      fail(copyFailedMessage);
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Etoile Gym", url: link.url });
      succeed(sharedMessage);
    } catch (failure) {
      // The share menu was closed: nothing went wrong.
      if (failure instanceof Error && failure.name === "AbortError") {
        return;
      }
      fail(shareFailedMessage);
    }
  }

  return (
    <section
      aria-labelledby={titleId}
      className="grid gap-3 rounded-lg border-2 border-brand p-3"
    >
      <h2
        id={titleId}
        ref={title}
        tabIndex={-1}
        className="font-heading text-base font-semibold text-primary outline-none"
      >
        {linkNames[link.kind]}
      </h2>
      <p className="break-words">
        Envoyez ce lien à {name}, et à personne d’autre : il permet de choisir
        le mot de passe de ce compte.
      </p>
      {/* Not a form field: the browser never saves or refills it, and
          translate="no" keeps it out of translation services. */}
      <p
        data-testid="new-link"
        translate="no"
        className="rounded-lg bg-muted p-3 font-mono text-sm break-all select-all"
      >
        {link.url}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button className="h-11" onClick={copy}>
          <CopyIcon aria-hidden="true" />
          Copier le lien
        </Button>
        {canShare ? (
          <Button variant="outline" className="h-11" onClick={share}>
            <Share2Icon aria-hidden="true" />
            Partager
          </Button>
        ) : null}
      </div>
      <FormError message={error} />
      <Hint tone="warning">
        Il ne s’affichera plus une fois cet écran quitté. Il sert une seule
        fois, jusqu’au {formatDateTime(link.expiresAt)}. Un lien copié reste
        dans le presse-papiers : attention sur un téléphone partagé.
      </Hint>
      <Button variant="ghost" className="h-11" onClick={onDone}>
        Terminé
      </Button>
    </section>
  );
}
