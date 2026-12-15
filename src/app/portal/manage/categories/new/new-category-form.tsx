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
  categoryFieldErrors,
  categorySchema,
} from "@/lib/catalogue/category-schemas";
import {
  categoryCreatedMessage,
  categoryNameTakenMessage,
} from "@/lib/catalogue/messages";
import { createCategory } from "../actions";
import { CategoryFields, type CategoryFormErrors } from "../category-fields";

const categoriesHref = "/portal/manage/categories";

export function NewCategoryForm() {
  const hydrated = useHydrated();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<CategoryFormErrors>({});
  const form = useRef<HTMLFormElement>(null);
  // Remounting the fields after a reset shows the next category's defaults.
  const [fieldsKey, setFieldsKey] = useState(0);
  // How many times this screen has been left since the submit: a late answer
  // must not move an admin who went elsewhere (docs/lessons-learned.md, L62).
  const departures = useRef(0);

  useLeaveScreen(() => {
    departures.current += 1;
    setErrors({});
    // The button stays disabled until the list is shown, then it is ready for
    // a later visit.
    setPending(false);
  });

  function fail(found: CategoryFormErrors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = categorySchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(categoryFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    // The screen the admin sees when the action answers.
    const shown = departures.current;
    try {
      const result = await createCategory(parsed.data);
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "created") {
        // Ready for the next category; `pending` stays on until the list is
        // shown, so a second tap cannot answer « name taken ».
        form.current?.reset();
        setFieldsKey((key) => key + 1);
        toast.add({ title: categoryCreatedMessage, type: "success" });
        if (departures.current === shown) {
          // Back to the list the new row now belongs to, at its end.
          router.push(categoriesHref);
        }
      } else if (result.status === "invalid-fields") {
        fail(result.errors, Object.values(result.errors)[0] ?? "");
      } else if (result.status === "name-taken") {
        const message = categoryNameTakenMessage(result.deactivated);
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
    <form
      ref={form}
      method="post"
      noValidate
      onSubmit={submit}
      className="grid gap-4"
    >
      <FormError message={errors.form} />
      <CategoryFields
        key={fieldsKey}
        defaults={{ name: "", symbol: "" }}
        errors={errors}
        disabled={!hydrated || pending}
      />
      <Button
        type="submit"
        className="h-12 w-full"
        disabled={!hydrated || pending}
      >
        {pending ? "Création…" : "Créer la catégorie"}
      </Button>
    </form>
  );
}
