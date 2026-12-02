"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  costumeModelSchema,
} from "@/lib/catalogue/catalogue-schemas";
import type { ColourRef } from "@/lib/catalogue/colors";
import { refusalMessage } from "@/lib/catalogue/messages";
import { type CreateModelResult, createModel } from "../actions";
import { ModelFields } from "../catalogue-fields";

type Errors = CatalogueErrors & { form?: string };

export function NewModelForm({ colours }: { colours: readonly ColourRef[] }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  useLeaveScreen(() => setErrors({}));

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = costumeModelSchema.safeParse({
      ...Object.fromEntries(data),
      colors: data.getAll("colors"),
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(catalogueFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    let result: CreateModelResult;
    try {
      result = await createModel(parsed.data);
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    if (result.status === "created") {
      toast.add({ title: "Costume créé.", type: "success" });
      router.push(`/portal/manage/catalogue/${result.costumeModelId}`);
    } else if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "");
    } else if (result.status === "invalid" || result.status === "failed") {
      const message = refusalMessage(result.status);
      fail({ form: message }, message);
    }
  }

  return (
    // method="post": if the browser ever sends this form itself, what was typed
    // must not end up in the address and in server logs.
    <form method="post" noValidate onSubmit={submit} className="grid gap-4">
      <FormError message={errors.form} />
      <ModelFields
        defaults={{ name: "", category: "BOTTOM", colors: [] }}
        colours={colours}
        errors={errors}
      />
      <Button
        type="submit"
        className="h-11 w-full"
        disabled={!hydrated || pending}
      >
        {pending ? "Création…" : "Créer le costume"}
      </Button>
    </form>
  );
}
