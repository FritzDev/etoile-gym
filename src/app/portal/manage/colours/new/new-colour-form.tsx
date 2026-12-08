"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import {
  colourFieldErrors,
  colourSchema,
} from "@/lib/catalogue/colour-schemas";
import {
  colourCreatedMessage,
  colourNameTakenMessage,
} from "@/lib/catalogue/messages";
import { createColour } from "../actions";
import {
  ColourFields,
  type ColourFormErrors,
  defaultColourHex,
} from "../colour-fields";

const coloursHref = "/portal/manage/colours";

export function NewColourForm({ nextSortOrder }: { nextSortOrder: number }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<ColourFormErrors>({});

  useLeaveScreen(() => setErrors({}));

  function fail(found: ColourFormErrors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = colourSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(colourFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      const result = await createColour(parsed.data);
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "created") {
        setPending(false);
        toast.add({ title: colourCreatedMessage, type: "success" });
        // Back to the list the new row now belongs to.
        router.push(coloursHref);
      } else if (result.status === "invalid-fields") {
        fail(result.errors, Object.values(result.errors)[0] ?? "");
      } else if (result.status === "name-taken") {
        const message = colourNameTakenMessage(result.deactivated);
        fail({ name: message }, message);
      } else if (result.status === "invalid" || result.status === "failed") {
        const message = refusalMessage(result.status);
        fail({ form: message }, message);
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  return (
    // method="post": if the browser ever sends this form itself, what was typed
    // must not end up in the address and in server logs.
    <form method="post" noValidate onSubmit={submit} className="grid gap-4">
      <FormError message={errors.form} />
      <ColourFields
        defaults={{
          name: "",
          hex: defaultColourHex,
          sortOrder: nextSortOrder,
        }}
        errors={errors}
        disabled={pending}
        large
      />
      <Button
        type="submit"
        className="h-12 w-full"
        disabled={!hydrated || pending}
      >
        {pending ? "Création…" : "Créer la couleur"}
      </Button>
    </form>
  );
}
