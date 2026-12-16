"use client";

import { type FormEvent, useId, useState } from "react";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  type BookingWindowErrors,
  bookingWindowFieldErrors,
  bookingWindowSchema,
} from "@/lib/booking/booking-window-schemas";
import { refusalMessage } from "@/lib/booking/messages";
import { type SaveBookingWindowResult, saveBookingWindow } from "./actions";

type Errors = BookingWindowErrors & { form?: string };

export function BookingWindowForm({
  opensAt,
  closesAt,
}: {
  // datetime-local values in Paris time, or empty when never set.
  opensAt: string;
  closesAt: string;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  // Next.js keeps earlier forms in the document: no two may share an id.
  const id = useId();
  const opensId = `${id}opens-at`;
  const closesId = `${id}closes-at`;

  useLeaveScreen(() => setErrors({}));

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = bookingWindowSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(bookingWindowFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    let result: SaveBookingWindowResult;
    try {
      result = await saveBookingWindow(parsed.data);
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    setPending(false);
    if (result.status === "saved") {
      toast.add({
        title: result.manuallyClosed
          ? "Période enregistrée. Les réservations restent fermées par un gestionnaire."
          : "Période de réservation enregistrée.",
        type: "success",
      });
    } else if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "");
    } else if (
      result.status !== "signed-out" &&
      result.status !== "forbidden"
    ) {
      const message = refusalMessage(result.status);
      fail({ form: message }, message);
    }
  }

  return (
    <form method="post" noValidate onSubmit={submit} className="grid gap-4">
      <FormError message={errors.form} />
      <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={opensId} className="text-[13px] font-semibold">
            Ouverture
          </Label>
          <Input
            id={opensId}
            name="opensAt"
            type="datetime-local"
            defaultValue={opensAt}
            className="h-12 rounded-xl px-3 lg:h-11"
            aria-invalid={errors.opensAt ? true : undefined}
            aria-describedby={errors.opensAt ? `${opensId}-error` : undefined}
          />
          <FieldError id={`${opensId}-error`} message={errors.opensAt} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={closesId} className="text-[13px] font-semibold">
            Fermeture
          </Label>
          <Input
            id={closesId}
            name="closesAt"
            type="datetime-local"
            defaultValue={closesAt}
            className="h-12 rounded-xl px-3 lg:h-11"
            aria-invalid={errors.closesAt ? true : undefined}
            aria-describedby={errors.closesAt ? `${closesId}-error` : undefined}
          />
          <FieldError id={`${closesId}-error`} message={errors.closesAt} />
        </div>
      </div>
      <div className="lg:flex lg:justify-end">
        <Button
          type="submit"
          className="h-12 w-full rounded-xl font-semibold lg:h-11 lg:w-auto lg:px-[18px]"
          disabled={!hydrated || pending}
        >
          {pending ? "Enregistrement…" : "Enregistrer la période"}
        </Button>
      </div>
    </form>
  );
}
