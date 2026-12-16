"use client";

import { CircleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

// The error itself is never shown: its message could hold private details. A
// retry asks Next.js to render the page again, so the reader is not taken away
// from where they were.
export function ErrorScreen({ retry }: { retry: () => void }) {
  return (
    <div
      role="alert"
      data-slot="error-screen"
      className="mx-auto grid w-full max-w-md gap-4 rounded-3xl border border-border bg-card p-6 text-center shadow-sm sm:p-8"
    >
      <span
        aria-hidden="true"
        className="mx-auto flex size-14 items-center justify-center rounded-full bg-status-danger text-status-danger-foreground"
      >
        <CircleAlertIcon className="size-6" />
      </span>
      <div className="grid gap-2">
        <h1 className="font-heading text-xl font-bold text-primary">
          Une erreur est survenue
        </h1>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          La page n’a pas pu s’afficher. Vérifiez votre connexion, puis
          réessayez.
        </p>
      </div>
      <Button className="h-12 w-full" onClick={() => retry()}>
        Réessayer
      </Button>
    </div>
  );
}
