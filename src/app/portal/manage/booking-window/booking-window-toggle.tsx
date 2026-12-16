"use client";

import { useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { refusalMessage } from "@/lib/booking/messages";
import {
  type BookingWindowClosedResult,
  closeBooking,
  reopenBooking,
} from "./actions";

export function BookingWindowToggle({ closed }: { closed: boolean }) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  function finish() {
    closeInTransition(() => {
      setPending(false);
      setConfirming(false);
    });
  }

  function fail(message: string) {
    finish();
    toast.add({ title: message, type: "error" });
  }

  async function change(nextClosed: boolean) {
    setPending(true);
    let result: BookingWindowClosedResult;
    try {
      result = await (nextClosed ? closeBooking : reopenBooking)();
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    finish();
    if (result.status === "closed") {
      toast.add({ title: "Réservations fermées.", type: "success" });
    } else if (result.status === "reopened") {
      // Lifting the stop leaves booking open, not open yet (normal, the dates
      // need no change) or closed because closesAt has passed (the admin must
      // set a new period).
      if (result.booking === "open") {
        toast.add({ title: "Réservations rouvertes.", type: "success" });
      } else if (result.booking === "not-open") {
        toast.add({
          title:
            "La fermeture manuelle est levée. Les réservations ouvriront à la date d’ouverture prévue.",
          type: "success",
        });
      } else {
        toast.add({
          title:
            "La fermeture manuelle est levée, mais la date de fermeture est passée. Réglez une nouvelle période.",
          type: "warning",
        });
      }
    } else if (
      result.status !== "signed-out" &&
      result.status !== "forbidden"
    ) {
      fail(refusalMessage(result.status));
    }
  }

  return (
    <>
      {closed ? (
        <Button
          className="h-12 w-full rounded-xl font-semibold lg:h-11 lg:w-auto lg:px-4"
          disabled={!hydrated || pending}
          onClick={() => void change(false)}
        >
          {pending ? "Réouverture…" : "Rouvrir les réservations"}
        </Button>
      ) : (
        <Button
          variant="outline"
          className="h-12 w-full rounded-xl border-status-danger-border bg-card font-semibold text-status-danger-foreground hover:bg-status-danger hover:text-status-danger-foreground lg:h-11 lg:w-auto lg:px-4"
          disabled={!hydrated || pending}
          onClick={() => setConfirming(true)}
        >
          Fermer les réservations
        </Button>
      )}

      <ConfirmDialog
        open={confirming}
        title="Fermer les réservations ?"
        message="Les coaches ne peuvent plus créer de réservation. Les remises et les retours continuent. Vous pourrez les rouvrir quand vous voulez."
        confirmLabel="Fermer les réservations"
        tone="danger"
        pending={pending}
        onConfirm={() => void change(true)}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
