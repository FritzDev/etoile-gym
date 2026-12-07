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
      className="grid gap-3 rounded-2xl border-2 border-brand bg-card p-4 lg:p-5"
    >
      <h2
        id={titleId}
        ref={title}
        tabIndex={-1}
        className="font-heading text-[15px] font-semibold text-primary outline-none lg:text-base"
      >
        {linkNames[link.kind]}
      </h2>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Envoyez ce lien à {name}, et à personne d’autre : il permet de choisir
        le mot de passe de ce compte.
      </p>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        {linkNames[link.kind]} en attente, valable jusqu’au{" "}
        {formatDateTime(link.expiresAt)}.
      </p>
      {/* Not a form field: the browser never saves or refills it, and
          translate="no" keeps it out of translation services. */}
      <div className="flex h-12 min-w-0 items-center gap-1 overflow-hidden rounded-xl border border-border bg-muted pr-1 pl-3">
        <p
          data-testid="new-link"
          translate="no"
          className="min-w-0 flex-1 truncate font-mono text-[13px] select-all"
        >
          {link.url}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label="Copier le lien"
          className="size-11 shrink-0 bg-card"
          onClick={copy}
        >
          <CopyIcon aria-hidden="true" />
        </Button>
      </div>
      {canShare ? (
        <Button className="h-12 w-full" onClick={share}>
          <Share2Icon aria-hidden="true" />
          Partager le lien
        </Button>
      ) : null}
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
