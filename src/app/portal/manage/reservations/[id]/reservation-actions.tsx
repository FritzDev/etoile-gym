"use client";

import { useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmStep } from "@/components/confirm-step";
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

  if (confirming === "check-out") {
    return (
      <ConfirmStep
        message={`La réservation « ${teamName} » de ${coachName} sera marquée sortie. Les costumes sont considérés comme remis.`}
        pending={pending}
        onConfirm={() => void runCheckOut()}
        onCancel={() => setConfirming(null)}
      />
    );
  }
  if (confirming === "cancel") {
    return (
      <ConfirmStep
        message={`Annuler la réservation « ${teamName} » de ${coachName} ? Tout le stock réservé redevient disponible.`}
        pending={pending}
        onConfirm={() => void runCancel()}
        onCancel={() => setConfirming(null)}
      />
    );
  }

  return (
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
  );
}
