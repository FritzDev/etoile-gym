"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Asks before an action that is hard to take back, in a dialog over the list.
export function ConfirmDialog({
  open,
  title,
  message,
  pending,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription className="break-words">
            {message}
          </DialogDescription>
        </DialogHeader>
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
      </DialogContent>
    </Dialog>
  );
}
