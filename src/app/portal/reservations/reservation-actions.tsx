"use client";

import { useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { refusalMessage } from "@/lib/reservations/messages";
import {
  type CancelMyReservationActionResult,
  cancelMyReservation,
  type RemoveMyReservationLineActionResult,
  removeMyReservationLine,
} from "./actions";

// One open line of a RESERVED reservation, as the buttons name it.
type OpenLine = {
  id: string;
  costumeModelName: string;
  label: string;
};

type Target = { kind: "reservation" } | { kind: "line"; line: OpenLine };

// The buttons a coach acts with on a RESERVED reservation: removing one line,
// or cancelling the whole reservation. Each asks first (docs/DECISIONS.md,
// 010) and then waits for the server: nothing is changed here before the
// server has changed it (stock rule 10, no optimistic UI). The refreshed page
// shows what the database says.
export function ReservationActions({
  reservationId,
  teamName,
  openLines,
}: {
  reservationId: string;
  teamName: string;
  openLines: OpenLine[];
}) {
  const [confirming, setConfirming] = useState<Target | null>(null);
  const [pending, setPending] = useState(false);

  function fail(message: string) {
    setPending(false);
    toast.add({ title: message, type: "error" });
  }

  async function removeLine(line: OpenLine) {
    setPending(true);
    let result: RemoveMyReservationLineActionResult;
    try {
      result = await removeMyReservationLine({
        reservationId,
        lineId: line.id,
      });
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    closeInTransition(() => {
      setPending(false);
      setConfirming(null);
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

  async function cancelReservation() {
    setPending(true);
    let result: CancelMyReservationActionResult;
    try {
      result = await cancelMyReservation({ reservationId });
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    closeInTransition(() => {
      setPending(false);
      setConfirming(null);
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

  const line = confirming?.kind === "line" ? confirming.line : null;

  return (
    <>
      <div className="grid gap-2">
        {openLines.map((openLine) => (
          <Button
            key={openLine.id}
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-end"
            disabled={pending}
            onClick={() => setConfirming({ kind: "line", line: openLine })}
          >
            Retirer « {openLine.costumeModelName} — taille {openLine.label} »
          </Button>
        ))}
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          disabled={pending}
          onClick={() => setConfirming({ kind: "reservation" })}
        >
          Annuler la réservation
        </Button>
      </div>

      <ConfirmDialog
        open={line !== null}
        title="Retirer cette ligne ?"
        message="La quantité redevient disponible. La réservation reste ouverte."
        subject={line?.costumeModelName}
        detail={line ? `Taille ${line.label} · ${teamName}` : undefined}
        confirmLabel="Retirer la ligne"
        tone="danger"
        pending={pending}
        onConfirm={() => {
          if (line) {
            void removeLine(line);
          }
        }}
        onCancel={() => setConfirming(null)}
      />

      <ConfirmDialog
        open={confirming?.kind === "reservation"}
        title="Annuler la réservation ?"
        message="Tout le stock réservé redevient disponible. La réservation reste dans l’historique, avec le statut Annulé."
        subject={teamName}
        confirmLabel="Annuler la réservation"
        tone="danger"
        pending={pending}
        onConfirm={() => void cancelReservation()}
        onCancel={() => setConfirming(null)}
      />
    </>
  );
}
