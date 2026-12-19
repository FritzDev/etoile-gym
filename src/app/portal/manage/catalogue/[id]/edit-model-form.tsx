"use client";

import { type FormEvent, useEffect, useState } from "react";
import { FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  costumeModelUpdateSchema,
} from "@/lib/catalogue/catalogue-schemas";
import type { CategoryRef } from "@/lib/catalogue/categories";
import type { ColourRef } from "@/lib/catalogue/colors";
import { refusalMessage } from "@/lib/catalogue/messages";
import { type UpdateModelResult, updateModel } from "../actions";
import { ModelFields } from "../catalogue-fields";
import { useSaveControls } from "./costume-detail";

type Errors = CatalogueErrors & { form?: string };

export function EditModelForm({
  costumeModelId,
  name,
  category,
  defaultColors,
  categories,
  colours,
  formId,
  showSubmit = true,
}: {
  costumeModelId: string;
  name: string;
  // The id of the model's category.
  category: string;
  defaultColors: readonly { id: string }[];
  // The categories the form offers: the active ones, plus the model's own
  // deactivated one (docs/DECISIONS.md, 067).
  categories: readonly CategoryRef[];
  colours: readonly ColourRef[];
  // The screen may own the submit button, fixed at the bottom of a phone.
  formId?: string;
  showSubmit?: boolean;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  // The screen owns the « Enregistrer » button when this form hides its own:
  // tell it when the fields are live and when a save is running, so a second
  // tap cannot send `updateModel` twice, and bring the Infos tab forward when
  // a refusal leaves its message there.
  const controls = useSaveControls();

  useEffect(() => {
    controls?.setHydrated(hydrated);
  }, [controls, hydrated]);

  useEffect(() => {
    controls?.setPending(pending);
  }, [controls, pending]);

  useLeaveScreen(() => setErrors({}));

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    controls?.showErrors();
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = costumeModelUpdateSchema.safeParse({
      ...Object.fromEntries(data),
      colors: data.getAll("colors"),
      costumeModelId,
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(catalogueFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    let result: UpdateModelResult;
    try {
      result = await updateModel(parsed.data);
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    setPending(false);
    if (result.status === "updated") {
      toast.add({ title: "Article enregistré.", type: "success" });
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
    <form
      id={formId}
      method="post"
      noValidate
      onSubmit={submit}
      className="grid gap-4"
    >
      <FormError message={errors.form} />
      <ModelFields
        defaults={{ name, category, colors: defaultColors }}
        categories={categories}
        colours={colours}
        errors={errors}
      />
      {showSubmit ? (
        <Button
          type="submit"
          className="h-11 w-full"
          disabled={!hydrated || pending}
        >
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      ) : null}
    </form>
  );
}
