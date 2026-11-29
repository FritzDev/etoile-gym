"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";

// Asks before an action that is hard to take back, in place on the page.
export function ConfirmStep({
  message,
  pending,
  onConfirm,
  onCancel,
}: {
  message: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const messageId = useId();
  const text = useRef<HTMLParagraphElement>(null);

  // Read out, and brought into view. The question comes first, above the
  // buttons, so neither appears where the first tap was: a second tap confirms
  // nothing (checked in e2e/accounts.spec.ts).
  useEffect(() => text.current?.focus(), []);

  return (
    <section
      aria-labelledby={messageId}
      className="grid gap-3 rounded-lg border border-destructive/40 p-3"
    >
      <p
        id={messageId}
        ref={text}
        tabIndex={-1}
        className="break-words outline-none"
      >
        {message}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button className="h-11" disabled={pending} onClick={onConfirm}>
          {pending ? "Un instant…" : "Confirmer"}
        </Button>
        <Button
          variant="outline"
          className="h-11"
          disabled={pending}
          onClick={onCancel}
        >
          Annuler
        </Button>
      </div>
    </section>
  );
}
