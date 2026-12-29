"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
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
  // Remounting the fields after a reset shows the next colour's defaults: the
  // default swatch, and the order the page is shown with again.
  const [fieldsKey, setFieldsKey] = useState(0);
  // How many times this screen has been left since the submit (see
  // use-new-link.ts): a late answer must not move an admin who went elsewhere.
  const departures = useRef(0);
  // A creation has answered, so the page kept, hidden, with the colour in it
  // must start again when it is left. A creation still running keeps the form
  // locked: leaving does not unlock a page the next visit could submit twice.
  const created = useRef(false);

  // The uncontrolled fields are remounted by their key, never reset through a
  // form ref: React detaches host refs while the page is hidden.
  function startAgain() {
    setFieldsKey((key) => key + 1);
    setErrors({});
  }

  useLeaveScreen(() => {
    departures.current += 1;
    setErrors({});
    // The button stays locked until the creation has answered, then the list
    // is shown and the page is ready for a later visit.
    if (!created.current) {
      return;
    }
    created.current = false;
    startAgain();
    setPending(false);
  });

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
    // The screen the admin sees when the action answers.
    const shown = departures.current;
    try {
      const result = await createColour(parsed.data);
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "created") {
        toast.add({ title: colourCreatedMessage, type: "success" });
        if (departures.current === shown) {
          // Ready for the next colour once this page is left; `pending` stays
          // on until then, so a second tap cannot answer « name taken ».
          created.current = true;
          // Back to the list the new row now belongs to.
          router.push(coloursHref);
          return;
        }
        // The admin left while the colour was created: do not move them, and
        // start the hidden page again here, since its own leave has already
        // run.
        startAgain();
        setPending(false);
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
        key={`${fieldsKey}-${nextSortOrder}`}
        defaults={{
          name: "",
          hex: defaultColourHex,
          sortOrder: nextSortOrder,
        }}
        errors={errors}
        disabled={!hydrated || pending}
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
