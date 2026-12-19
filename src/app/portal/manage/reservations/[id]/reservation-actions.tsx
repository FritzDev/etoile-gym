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

const stateMessage =
  "Pas encore sortie. Après la remise des articles, marquez la sortie : la date et votre nom seront enregistrés.";

// The two actions an admin can take on a RESERVED reservation: recording the
// handout, or cancelling it. The handout is the main button, on the phone's
// fixed bar and in the computer's action card; cancelling stays reachable
// beside it. Each asks first, then waits for the server: nothing changes here
// before the server has changed it (stock rule 10, no optimistic UI).
export function AdminReservationActions({
  reservationId,
  teamName,
  coachName,
  version,
}: {
  reservationId: string;
  teamName: string;
  coachName: string;
  // The reservation's own last change, as the page loaded it: the checkout
  // is refused as stale when a coach changed the lines in between
  // (docs/DECISIONS.md, 065).
  version: string;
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
      result = await checkOutReservation({ reservationId, version });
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
      <section className="hidden gap-3 rounded-2xl border border-border bg-card p-5 lg:grid">
        <h2 className="font-heading text-sm font-semibold text-primary">
          Sortie
        </h2>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {stateMessage}
        </p>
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
          className="h-11 w-full border-status-danger-border text-status-danger-foreground hover:bg-status-danger hover:text-status-danger-foreground"
          disabled={pending}
          onClick={() => setConfirming("cancel")}
        >
          Annuler la réservation
        </Button>
      </section>

      {/* The phone's main action, where the thumb reaches it. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <Button
          type="button"
          className="h-12 w-full"
          disabled={pending}
          onClick={() => setConfirming("check-out")}
        >
          Marquer sorti
        </Button>
      </div>

      <div className="grid gap-2 lg:hidden">
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {stateMessage}
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full border-status-danger-border text-status-danger-foreground hover:bg-status-danger hover:text-status-danger-foreground"
          disabled={pending}
          onClick={() => setConfirming("cancel")}
        >
          Annuler la réservation
        </Button>
      </div>

      <ConfirmDialog
        open={confirming === "check-out"}
        title="Marquer cette réservation sortie ?"
        message="Les articles sont considérés comme remis. La réservation passe au statut Sorti."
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
