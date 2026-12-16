"use client";

import { type FormEvent, useState } from "react";
import { FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import {
  categoryFieldErrors,
  categoryUpdateSchema,
} from "@/lib/catalogue/category-schemas";
import {
  categoryNameTakenMessage,
  categoryRefusalMessage,
  categoryUpdatedMessage,
} from "@/lib/catalogue/messages";
import { updateCategory } from "../actions";
import { CategoryFields, type CategoryFormErrors } from "../category-fields";

export function EditCategoryForm({
  categoryId,
  name,
  symbol,
  detail,
}: {
  categoryId: string;
  name: string;
  symbol: string;
  detail: string;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<CategoryFormErrors>({});

  useLeaveScreen(() => setErrors({}));

  function fail(found: CategoryFormErrors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = categoryUpdateSchema.safeParse({
      ...Object.fromEntries(new FormData(event.currentTarget)),
      categoryId,
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(categoryFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      const result = await updateCategory(parsed.data);
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      setPending(false);
      if (result.status === "updated") {
        toast.add({ title: categoryUpdatedMessage, type: "success" });
      } else if (result.status === "invalid-fields") {
        fail(result.errors, Object.values(result.errors)[0] ?? "");
      } else if (result.status === "name-taken") {
        const message = categoryNameTakenMessage(result.deactivated);
        fail({ name: message }, message);
      } else if (result.status === "not-found") {
        const message = categoryRefusalMessage(result.status);
        fail({ form: message }, message);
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
      <CategoryFields
        defaults={{ name, symbol }}
        errors={errors}
        disabled={!hydrated || pending}
      />
      <p className="text-sm text-muted-foreground">{detail}</p>
      <Button
        type="submit"
        className="h-12 w-full"
        disabled={!hydrated || pending}
      >
        {pending ? "Enregistrement…" : "Enregistrer"}
      </Button>
    </form>
  );
}
