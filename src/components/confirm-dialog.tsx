"use client";

import { cn } from "cn";
import { CheckIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Asks before an action that is hard to take back. A phone gets a bottom
// sheet, a computer a centred dialog (docs/DECISIONS.md, 055). The icon and the
// action button take the danger tone for an action that removes or cancels
// something, and the primary tone otherwise. Base UI's dialog traps the focus,
// closes with Escape and returns it where it was.
export function ConfirmDialog({
  open,
  title,
  message,
  subject,
  detail,
  confirmLabel,
  tone = "primary",
  pending,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  // A question: "Désactiver cette équipe ?".
  title: string;
  // The consequence, in one or two sentences.
  message: string;
  // What the action applies to: a name, a date, a count.
  subject?: string;
  detail?: string;
  // The action itself, as the button names it.
  confirmLabel: string;
  tone?: "danger" | "primary";
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const Icon = tone === "danger" ? XIcon : CheckIcon;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // An action is running: the dialog closes with its fresh render, and a
        // stray Escape or overlay tap must not take the question away first.
        if (!next && !pending) {
          onCancel();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={cn(
          "inset-x-0 bottom-0 top-auto left-0 w-full max-w-none translate-x-0 translate-y-0 gap-4 rounded-b-none rounded-t-3xl border-0 p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:max-w-none lg:inset-x-auto lg:top-1/2 lg:bottom-auto lg:left-1/2 lg:w-full lg:max-w-[480px] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-3xl lg:p-7",
        )}
      >
        {/* The handle of the phone's sheet; the board has no other close button. */}
        <span
          aria-hidden="true"
          className="mx-auto h-1.5 w-10 rounded-full bg-border lg:hidden"
        />

        <DialogHeader className="gap-4">
          <div className="flex items-start gap-3.5 lg:gap-4">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-12 shrink-0 items-center justify-center rounded-full lg:size-11",
                tone === "danger"
                  ? "bg-status-danger text-status-danger-foreground"
                  : "bg-status-success text-status-success-foreground",
              )}
            >
              <Icon className="size-5" />
            </span>
            <div className="grid min-w-0 gap-2">
              <DialogTitle className="font-heading text-xl font-bold break-words text-primary">
                {title}
              </DialogTitle>
              <DialogDescription className="text-[15px] leading-relaxed break-words text-muted-foreground">
                {message}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {subject || detail ? (
          <div className="grid gap-0.5 rounded-xl border border-border bg-muted px-3.5 py-3">
            {subject ? (
              <span className="text-sm font-semibold break-words">
                {subject}
              </span>
            ) : null}
            {detail ? (
              <span className="text-[13px] text-muted-foreground break-words">
                {detail}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5 lg:flex-row-reverse lg:justify-end lg:gap-2.5">
          <Button
            className={cn(
              "h-12 lg:h-11",
              tone === "danger"
                ? "bg-status-danger-foreground text-primary-foreground hover:bg-status-danger-foreground/90"
                : undefined,
            )}
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? "Un instant…" : confirmLabel}
          </Button>
          <Button
            variant="outline"
            className="h-12 lg:h-11"
            disabled={pending}
            onClick={onCancel}
          >
            Garder
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
