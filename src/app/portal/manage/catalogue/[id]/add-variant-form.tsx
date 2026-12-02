"use client";

import { type FormEvent, useRef, useState } from "react";
import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import type { Color } from "@/generated/prisma/enums";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  newVariantSchema,
} from "@/lib/catalogue/catalogue-schemas";
import {
  colorsTakenMessage,
  labelTakenMessage,
  refusalMessage,
} from "@/lib/catalogue/messages";
import { createVariant, restoreVariant } from "../actions";
import { VariantFields } from "../catalogue-fields";
import { runAction } from "../run-action";

type Errors = CatalogueErrors & { form?: string };

export function AddVariantForm({
  costumeModelId,
  nextSortOrder,
  defaultColors,
}: {
  costumeModelId: string;
  nextSortOrder: number;
  defaultColors: Color[];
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
    const data = new FormData(current);
    const parsed = newVariantSchema.safeParse({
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
    setArchivedOffer(undefined);
    await runAction(
      () => createVariant(parsed.data),
      (result) => {
        setPending(false);
        if (result.status === "created") {
          current.reset();
          toast.add({ title: "Taille ajoutée.", type: "success" });
        } else if (result.status === "invalid-fields") {
          fail(result.errors, Object.values(result.errors)[0] ?? "");
        } else if (result.status === "size-taken") {
          const message = labelTakenMessage(result);
          if (result.archived && result.variantId) {
            setErrors({ form: message });
            setArchivedOffer({
              variantId: result.variantId,
              label: result.label,
            });
          } else {
            fail({ sizeValue: message }, message);
          }
        } else if (result.status === "colors-taken") {
          const message = colorsTakenMessage();
          fail({ colors: message }, message);
        } else {
          const message = refusalMessage(result.status);
          fail({ form: message }, message);
        }
      },
      (message) => fail({ form: message }, message),
    );
  }

  async function restore() {
    if (!archivedOffer) {
      return;
    }
    setRestoring(true);
    setErrors({});
    await runAction(
      () => restoreVariant({ variantId: archivedOffer.variantId }),
      (result) => {
        setRestoring(false);
        if (result.status === "restored") {
          setArchivedOffer(undefined);
          // The chosen size now names the restored variant: a second submit
          // would only answer that it already exists.
          form.current?.reset();
          toast.add({
            title: "Taille restaurée. Elle est de nouveau dans le catalogue.",
            type: "success",
          });
        } else {
          const message = refusalMessage(result.status);
          fail({ form: message }, message);
        }
      },
      (message) => {
        setRestoring(false);
        fail({ form: message }, message);
      },
    );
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
          sizeValue: null,
          sizeType: "AGE",
          sortOrder: nextSortOrder,
          totalQty: 0,
          colors: defaultColors,
        }}
        errors={errors}
        followListOrder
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
