"use client";

import { type FormEvent, useRef, useState } from "react";
import { FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  newVariantSchema,
} from "@/lib/catalogue-schemas";
import {
  type CreateVariantResult,
  createVariant,
  restoreVariant,
} from "../actions";
import { VariantFields } from "../catalogue-fields";
import { labelTakenMessage, refusalMessage } from "../messages";

type Errors = CatalogueErrors & { form?: string };

export function AddVariantForm({
  costumeModelId,
  nextSortOrder,
}: {
  costumeModelId: string;
  nextSortOrder: number;
}) {
  const hydrated = useHydrated();
  const form = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [archivedOffer, setArchivedOffer] = useState<{
    variantId: string;
    label: string;
  }>();

  useLeaveScreen(() => {
    setErrors({});
    setArchivedOffer(undefined);
  });

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Kept now: React clears currentTarget once this handler waits.
    const current = event.currentTarget;
    const parsed = newVariantSchema.safeParse({
      ...Object.fromEntries(new FormData(current)),
      costumeModelId,
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(catalogueFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    setArchivedOffer(undefined);
    let result: CreateVariantResult;
    try {
      result = await createVariant(parsed.data);
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    setPending(false);
    if (result.status === "created") {
      current.reset();
      toast.add({ title: "Taille ajoutée.", type: "success" });
    } else if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "");
    } else if (result.status === "label-taken") {
      const message = labelTakenMessage(result);
      if (result.archived && result.variantId) {
        setErrors({ form: message });
        setArchivedOffer({ variantId: result.variantId, label: result.label });
      } else {
        fail({ label: message }, message);
      }
    } else if (
      result.status !== "signed-out" &&
      result.status !== "forbidden"
    ) {
      const message = refusalMessage(result.status);
      fail({ form: message }, message);
    }
  }

  async function restore() {
    if (!archivedOffer) {
      return;
    }
    setRestoring(true);
    setErrors({});
    let result: Awaited<ReturnType<typeof restoreVariant>>;
    try {
      result = await restoreVariant({ variantId: archivedOffer.variantId });
    } catch {
      const message = refusalMessage("failed");
      setRestoring(false);
      fail({ form: message }, message);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    setRestoring(false);
    if (result.status === "restored") {
      setArchivedOffer(undefined);
      toast.add({
        title: "Taille restaurée. Elle est de nouveau dans le catalogue.",
        type: "success",
      });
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
      ref={form}
      method="post"
      noValidate
      onSubmit={submit}
      className="grid gap-4 rounded-lg border p-3"
    >
      <p className="font-medium">Ajouter une taille</p>
      <FormError message={errors.form} />
      <VariantFields
        defaults={{
          label: "",
          sizeType: "AGE",
          sortOrder: nextSortOrder,
          totalQty: 0,
        }}
        errors={errors}
      />
      {archivedOffer ? (
        <Button
          type="button"
          className="h-11 w-full"
          disabled={!hydrated || restoring}
          onClick={restore}
        >
          {restoring
            ? "Restauration…"
            : `Restaurer la taille « ${archivedOffer.label} »`}
        </Button>
      ) : null}
      <Button
        type="submit"
        className="h-11 w-full"
        disabled={!hydrated || pending}
      >
        {pending ? "Ajout…" : "Ajouter la taille"}
      </Button>
    </form>
  );
}
