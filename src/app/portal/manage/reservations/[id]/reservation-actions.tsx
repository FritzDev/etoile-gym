"use client";

import { useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { refusalMessage } from "@/lib/reservations/messages";
import {
  type CancelAdminReservationActionResult,
  type CheckOutReservationActionResult,
  cancelReservation,
  checkOutReservation,
} from "../actions";

type Target = "check-out" | "cancel";

// The two buttons an admin acts with on a RESERVED reservation: recording the
// handout, or cancelling it. Each asks first, then waits for the server:
// nothing changes here before the server has changed it (stock rule 10, no
// optimistic UI). The refreshed page shows what the database says.
export function AdminReservationActions({
  reservationId,
  teamName,
  coachName,
}: {
  reservationId: string;
  teamName: string;
  coachName: string;
}) {
  const [confirming, setConfirming] = useState<Target | null>(null);
  const [pending, setPending] = useState(false);

  function fail(message: string) {
    setPending(false);
    toast.add({ title: message, type: "error" });
  }

  async function runCheckOut() {
    setPending(true);
    let result: CheckOutReservationActionResult;
    try {
      result = await checkOutReservation({ reservationId });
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
    if (result.status === "checked-out") {
      toast.add({
        title: "Réservation marquée sortie.",
        type: "success",
      });
    } else {
      toast.add({ title: refusalMessage(result.status), type: "error" });
    }
  }

  async function runCancel() {
    setPending(true);
    let result: CancelAdminReservationActionResult;
    try {
      result = await cancelReservation({ reservationId });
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

  return (
    <>
      <div className="grid gap-2">
        <Button
          type="button"
          className="h-11 w-full"
          disabled={pending}
          onClick={() => setConfirming("check-out")}
        >
          Marquer sorti
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          disabled={pending}
          onClick={() => setConfirming("cancel")}
        >
          Annuler la réservation
        </Button>
      </div>

      <ConfirmDialog
        open={confirming === "check-out"}
        title="Marquer cette réservation sortie ?"
        message="Les costumes sont considérés comme remis. La réservation passe au statut Sorti."
        subject={teamName}
        detail={coachName}
        confirmLabel="Marquer sorti"
        cancelLabel="Annuler"
        pending={pending}
        onConfirm={() => void runCheckOut()}
        onCancel={() => setConfirming(null)}
      />

      <ConfirmDialog
        open={confirming === "cancel"}
        title="Annuler la réservation ?"
        message="Tout le stock réservé redevient disponible. La réservation reste dans l’historique, avec le statut Annulé."
        subject={teamName}
        detail={coachName}
        confirmLabel="Annuler la réservation"
        tone="danger"
        pending={pending}
        onConfirm={() => void runCancel()}
        onCancel={() => setConfirming(null)}
      />
    </>
  );
}
