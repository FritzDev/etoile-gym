"use client";

import { useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { refusalMessage } from "@/lib/reservations/messages";
import type { MyReservationLine } from "@/lib/reservations/my-reservations";
import {
  type CancelMyReservationActionResult,
  cancelMyReservation,
  type RemoveMyReservationLineActionResult,
  removeMyReservationLine,
} from "./actions";

type OpenLine = Pick<MyReservationLine, "id" | "costumeModelName" | "label">;

// Removing one line of a RESERVED reservation. It asks first
// (docs/DECISIONS.md, 010), then waits for the server: nothing is changed here
// before the server has changed it (stock rule 10, no optimistic UI). The
// refreshed page shows what the database says.
export function RemoveLineButton({
  reservationId,
  teamName,
  line,
}: {
  reservationId: string;
  teamName: string;
  line: OpenLine;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    let result: RemoveMyReservationLineActionResult;
    try {
      result = await removeMyReservationLine({
        reservationId,
        lineId: line.id,
      });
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
        disabled={pending}
        aria-label={`Retirer « ${line.costumeModelName} — taille ${line.label} » de l’équipe ${teamName}`}
        onClick={() => setOpen(true)}
      >
        <span className="hidden lg:inline">Retirer la ligne</span>
        <span className="lg:hidden">Retirer</span>
      </Button>

      <ConfirmDialog
        open={open}
        title="Retirer cette ligne ?"
        message="La quantité redevient disponible. La réservation reste ouverte."
        subject={line.costumeModelName}
        detail={`Taille ${line.label} · ${teamName}`}
        confirmLabel="Retirer la ligne"
        tone="danger"
        pending={pending}
        onConfirm={() => void remove()}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

// Cancelling the whole RESERVED reservation, with the same rules as a line
// removal: ask first, then let the server decide.
export function CancelReservationButton({
  reservationId,
  teamName,
}: {
  reservationId: string;
  teamName: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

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
        disabled={pending}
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
