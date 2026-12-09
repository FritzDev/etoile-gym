"use client";

import { useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/catalogue/messages";
import { archiveModel, restoreModel } from "../actions";
import { runAction } from "../run-action";

// What the control that started the action meant to do. The dialog asks to
// archive; the card's one-tap branch restores.
type Intent = "archive" | "restore";

export function ModelArchiveButton({
  costumeModelId,
  name,
  archived,
}: {
  costumeModelId: string;
  name: string;
  archived: boolean;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState<Intent>();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();

  useLeaveScreen(() => {
    setConfirming(false);
    setError(undefined);
  });

  function finish() {
    closeInTransition(() => {
      setPending(undefined);
      setConfirming(false);
    });
  }

  function fail(message: string) {
    finish();
    setError(message);
    toast.add({ title: message, type: "error" });
  }

  // The intent comes from the control that started the action, not from the
  // current prop: a fresh render can turn `archived` true under an open
  // confirmation, whose button still means « Archiver ».
  async function run(intent: Intent) {
    setPending(intent);
    setError(undefined);
    await runAction(
      () =>
        (intent === "archive" ? archiveModel : restoreModel)({
          costumeModelId,
        }),
      (result) => {
        finish();
        if (result.status === "archived" || result.status === "restored") {
          toast.add({
            title:
              intent === "archive" ? "Costume archivé." : "Costume restauré.",
            type: "success",
          });
        } else {
          fail(refusalMessage(result.status));
        }
      },
      fail,
    );
  }

  return (
    <>
      <div
        className={
          archived
            ? "grid gap-3 rounded-2xl border border-border bg-card p-4"
            : "grid gap-3 rounded-2xl border border-status-danger-border bg-card p-4"
        }
      >
        <h2 className="font-heading text-base font-semibold text-primary">
          {archived ? "Restaurer le costume" : "Archiver le costume"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {archived
            ? "Ce costume est archivé : il est caché du catalogue et ne peut pas être réservé. Ses tailles et son historique sont intacts."
            : "Il sera caché du catalogue et ne pourra plus être réservé. Ses tailles et son historique sont conservés."}
        </p>
        <FormError message={error} />
        <Button
          variant={archived ? "default" : "outline"}
          className={
            archived
              ? "h-11 w-full"
              : "h-11 w-full border-status-danger-border text-status-danger-foreground hover:bg-status-danger hover:text-status-danger-foreground"
          }
          disabled={!hydrated || pending !== undefined}
          onClick={() => (archived ? void run("restore") : setConfirming(true))}
        >
          {pending === "restore"
            ? "Restauration…"
            : pending === "archive"
              ? "Archivage…"
              : archived
                ? "Restaurer le costume"
                : "Archiver le costume"}
        </Button>
      </div>

      {/* Always mounted, so a successful archive closes the sheet instead of
          tearing it out with the card it belongs to. */}
      <ConfirmDialog
        open={confirming}
        title="Archiver ce costume ?"
        message="Il disparaît du catalogue et ne peut plus être réservé. Ses tailles, son historique et les réservations en cours ne changent pas. Vous pourrez le restaurer."
        subject={name}
        confirmLabel="Archiver le costume"
        tone="danger"
        pending={pending !== undefined}
        onConfirm={() => void run("archive")}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
