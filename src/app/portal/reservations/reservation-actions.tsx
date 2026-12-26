"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import { useId, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FieldError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { labelWithSizeWord } from "@/lib/catalogue/sizes";
import { refusalMessage } from "@/lib/reservations/messages";
import { changeMyReservationLineSchema } from "@/lib/reservations/my-reservation-schemas";
import type { MyReservationLine } from "@/lib/reservations/my-reservations";
import {
  type CancelMyReservationActionResult,
  type ChangeMyReservationLineActionResult,
  cancelMyReservation,
  changeMyReservationLine,
  type RemoveMyReservationLineActionResult,
  removeMyReservationLine,
} from "./actions";

type OpenLine = Pick<
  MyReservationLine,
  "id" | "articleModelName" | "label" | "quantity"
>;

// Changing one line of a RESERVED reservation (docs/DECISIONS.md, 062):
// « Modifier » opens the line with its quantity, and removing it stays a
// separate, explicit action. Nothing changes here before the server has
// changed it (stock rule 10, no optimistic UI): the dialog only holds a
// draft, and the refreshed page shows what the database says.
export function ChangeLineButton({
  reservationId,
  teamName,
  line,
}: {
  reservationId: string;
  teamName: string;
  line: OpenLine;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState(false);
  // The draft the field holds, seeded from the line each time the dialog
  // opens, so a dialog opened from an older render never offers a quantity
  // the server no longer holds. The dialog validates with the action's own
  // schema (CLAUDE.md → Writes): a draft that fails never reaches the
  // server, and the field shows the schema's French message.
  const [draft, setDraft] = useState(String(line.quantity));
  // A blank field is a missing quantity, not the number 0: a number input
  // also reports non-numeric text as "", so both show the schema's own
  // « Saisissez une quantité. » instead of the minimum's message.
  const parsed = changeMyReservationLineSchema.shape.quantity.safeParse(
    draft.trim() === "" ? undefined : Number(draft),
  );
  const fieldError = parsed.success ? null : parsed.error.issues[0]?.message;
  // The steppers step from the valid quantity the draft holds, and a draft
  // that failed starts again from the saved one: the field shows the value
  // a step lands on before anything is saved.
  const current = parsed.success ? parsed.data : line.quantity;
  // A tap lost before hydration would never open the dialog
  // (docs/lessons-learned.md, L35): the trigger waits for it.
  const hydrated = useHydrated();

  function edit(next: boolean) {
    // An action is running: the dialog closes with its fresh render, and a
    // stray Escape or overlay tap must not take it away first.
    if (!next && pending) {
      return;
    }
    setEditing(next);
  }

  // Removing the whole line asks first (docs/DECISIONS.md, 010), with
  // today's behaviour: the editor closes so the question is the only thing
  // on screen.
  function askRemove() {
    setEditing(false);
    setConfirming(true);
  }

  async function save() {
    // A draft the schema refuses is never sent: the server cannot answer a
    // quantity the field does not show.
    if (!parsed.success) {
      return;
    }
    setPending(true);
    let result: ChangeMyReservationLineActionResult;
    try {
      result = await changeMyReservationLine({
        reservationId,
        lineId: line.id,
        quantity: parsed.data,
      });
    } catch {
      setPending(false);
      toast.add({ title: refusalMessage("failed"), type: "error" });
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "changed" || result.status === "unchanged") {
      closeInTransition(() => {
        setPending(false);
        setEditing(false);
      });
      // An unchanged answer means the line already held this quantity, by
      // a change made elsewhere: say it, the same as the server's result.
      toast.add({
        title:
          result.status === "changed"
            ? "Quantité mise à jour."
            : "La ligne a déjà cette quantité.",
        type: result.status === "changed" ? "success" : "info",
      });
      return;
    }
    setPending(false);
    toast.add({ title: refusalMessage(result.status), type: "error" });
  }

  async function remove() {
    setRemoving(true);
    let result: RemoveMyReservationLineActionResult;
    try {
      result = await removeMyReservationLine({
        reservationId,
        lineId: line.id,
      });
    } catch {
      setRemoving(false);
      toast.add({ title: refusalMessage("failed"), type: "error" });
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    closeInTransition(() => {
      setRemoving(false);
      setConfirming(false);
    });
    if (result.status === "removed") {
      toast.add({
        title: result.cancelled
          ? "Ligne retirée : la réservation n’a plus de ligne et est annulée."
          : "Ligne retirée. La quantité redevient disponible.",
        type: "success",
      });
    } else {
      toast.add({ title: refusalMessage(result.status), type: "error" });
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 shrink-0 px-2.5 text-[13px]"
        disabled={pending || removing || !hydrated}
        aria-label={`Modifier « ${line.articleModelName} — taille ${line.label} » de l’équipe ${teamName}`}
        onClick={() => {
          setDraft(String(line.quantity));
          setEditing(true);
        }}
      >
        Modifier
      </Button>

      <Dialog open={editing} onOpenChange={edit}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-words">Modifier la ligne</DialogTitle>
            <DialogDescription>
              Diminuer la quantité rend les pièces au stock. L’augmenter en
              réserve d’autres, pendant la période de réservation et dans la
              limite du stock disponible.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-0.5 rounded-xl border border-border bg-muted px-3.5 py-3">
            <span className="text-sm font-semibold break-words">
              {line.articleModelName}
            </span>
            <span className="text-[13px] text-muted-foreground">
              {labelWithSizeWord(line.label)} · {teamName}
            </span>
          </div>

          <form
            method="post"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
            className="grid gap-3"
          >
            <QuantityField
              draft={draft}
              current={current}
              pending={pending}
              error={fieldError}
              onDraft={setDraft}
              onStep={(next) => setDraft(String(next))}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="submit"
                className="h-11"
                // Saving the quantity the line already holds does nothing:
                // the server would answer "unchanged", so the button stays
                // off until the draft differs. A draft the schema refuses
                // cannot be sent either: its message is on the field.
                disabled={
                  pending || !parsed.success || parsed.data === line.quantity
                }
              >
                {pending ? "Enregistrement…" : "Enregistrer"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11 border-status-danger-border text-status-danger-foreground hover:bg-status-danger hover:text-status-danger-foreground"
                disabled={pending || removing}
                onClick={askRemove}
              >
                Retirer la ligne
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirming}
        title="Retirer cette ligne ?"
        message="La quantité redevient disponible. La réservation reste ouverte."
        subject={line.articleModelName}
        detail={`${labelWithSizeWord(line.label)} · ${teamName}`}
        confirmLabel="Retirer la ligne"
        tone="danger"
        pending={removing}
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}

// A stepper rather than a bare number, as the basket's: a coach on a phone
// changes a quantity with the thumb, and the field still accepts a typed
// value. Every target is at least 44 by 44 px. The stock is not known here,
// so nothing caps the value: the schema's own bound answers, and the server
// says why a raise is refused.
function QuantityField({
  draft,
  current,
  pending,
  error,
  onDraft,
  onStep,
}: {
  draft: string;
  current: number;
  pending: boolean;
  error: string | null;
  onDraft: (draft: string) => void;
  onStep: (quantity: number) => void;
}) {
  const id = useId();
  const errorId = `${id}quantity-error`;

  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="secondary"
          size="icon-lg"
          aria-label="Diminuer la quantité"
          disabled={pending || current <= 1}
          onClick={() => onStep(Math.max(1, current - 1))}
          className="size-11 rounded-xl"
        >
          <MinusIcon />
        </Button>
        <Input
          id={`${id}quantity`}
          aria-label="Quantité"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          type="number"
          inputMode="numeric"
          min={1}
          value={draft}
          disabled={pending}
          onChange={(event) => {
            // Read the field here, never inside an updater
            // (docs/lessons-learned.md, L28).
            onDraft(event.currentTarget.value);
          }}
          className="h-11 w-14 text-center text-base [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <Button
          type="button"
          variant="secondary"
          size="icon-lg"
          aria-label="Augmenter la quantité"
          disabled={pending}
          onClick={() => onStep(current + 1)}
          className="size-11 rounded-xl"
        >
          <PlusIcon />
        </Button>
      </div>
      <FieldError id={errorId} message={error ?? undefined} />
    </div>
  );
}

// Cancelling the whole RESERVED reservation, with the same rules as a line
// change: ask first, then let the server decide.
export function CancelReservationButton({
  reservationId,
  teamName,
}: {
  reservationId: string;
  teamName: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  // A tap lost before hydration would never open the dialog
  // (docs/lessons-learned.md, L35): the trigger waits for it.
  const hydrated = useHydrated();

  async function cancel() {
    setPending(true);
    let result: CancelMyReservationActionResult;
    try {
      result = await cancelMyReservation({ reservationId });
    } catch {
      setPending(false);
      toast.add({ title: refusalMessage("failed"), type: "error" });
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    closeInTransition(() => {
      setPending(false);
      setOpen(false);
    });
    if (result.status === "cancelled") {
      toast.add({
        title: "Réservation annulée. Le stock redevient disponible.",
        type: "success",
      });
    } else {
      toast.add({ title: refusalMessage(result.status), type: "error" });
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full border-status-danger-border text-status-danger-foreground hover:bg-status-danger hover:text-status-danger-foreground lg:w-auto"
        disabled={pending || !hydrated}
        aria-label={`Annuler la réservation de l’équipe ${teamName}`}
        onClick={() => setOpen(true)}
      >
        Annuler la réservation
      </Button>

      <ConfirmDialog
        open={open}
        title="Annuler la réservation ?"
        message="Tout le stock réservé redevient disponible. La réservation reste dans l’historique, avec le statut Annulé."
        subject={teamName}
        confirmLabel="Annuler la réservation"
        tone="danger"
        pending={pending}
        onConfirm={() => void cancel()}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
