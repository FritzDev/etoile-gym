"use client";

import { useState } from "react";
import { FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/booking/messages";
import {
  type BookingWindowClosedResult,
  closeBooking,
  reopenBooking,
} from "./actions";

export function BookingWindowToggle({ closed }: { closed: boolean }) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useLeaveScreen(() => setError(undefined));

  function fail(message: string) {
    setPending(false);
    setError(message);
    toast.add({ title: message, type: "error" });
  }

  async function run() {
    setPending(true);
    setError(undefined);
    let result: BookingWindowClosedResult;
    try {
      result = await (closed ? reopenBooking : closeBooking)();
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    setPending(false);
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
    <div className="grid gap-3">
      <Hint tone={closed ? "warning" : "info"}>
        {closed
          ? "Les réservations sont fermées par un gestionnaire, quelles que soient les dates. Les rouvrir ne change pas les dates : si la fermeture est passée, réglez une nouvelle période."
          : "Fermer les réservations tout de suite, quelles que soient les dates. Vous pourrez les rouvrir de la même façon."}
      </Hint>
      <FormError message={error} />
      <Button
        variant={closed ? "default" : "outline"}
        className={
          closed
            ? "h-11 w-full"
            : "h-11 w-full border-destructive/40 text-destructive hover:text-destructive"
        }
        disabled={!hydrated || pending}
        onClick={run}
      >
        {pending
          ? closed
            ? "Réouverture…"
            : "Fermeture…"
          : closed
            ? "Rouvrir les réservations"
            : "Fermer les réservations"}
      </Button>
    </div>
  );
}
