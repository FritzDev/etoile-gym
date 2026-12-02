"use client";

import { type FormEvent, useState } from "react";
import { FormError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import type { SizeType } from "@/generated/prisma/enums";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  newVariantSchema,
} from "@/lib/catalogue/catalogue-schemas";
import type { ColourRef } from "@/lib/catalogue/colors";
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
  availableColours,
}: {
  costumeModelId: string;
  nextSortOrder: number;
  defaultColors: readonly { id: string }[];
  availableColours: readonly ColourRef[];
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [archivedOffer, setArchivedOffer] = useState<{
    variantId: string;
    label: string;
  }>();
  // The type stays on the one the admin just used, so several sizes of a list
  // can be added in a row. The key remounts the fields after a create or a
  // restore: the DOM's reset alone would leave their React state in place.
  const [sizeType, setSizeType] = useState<SizeType>("AGE");
  const [fieldsKey, setFieldsKey] = useState(0);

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

    setSizeType(parsed.data.sizeType);
    setPending(true);
    setErrors({});
    setArchivedOffer(undefined);
    await runAction(
      () => createVariant(parsed.data),
      (result) => {
        setPending(false);
        if (result.status === "created") {
          setFieldsKey((key) => key + 1);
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
          const message = colorsTakenMessage(result);
          if (result.archived) {
            setErrors({ form: message });
            setArchivedOffer({
              variantId: result.variantId,
              label: result.label,
            });
          } else {
            fail({ colors: message }, message);
          }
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
          // would only answer that it already exists. Remounting clears the
          // value and the order, keeping the type they were chosen in.
          setFieldsKey((key) => key + 1);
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
      method="post"
      noValidate
      onSubmit={submit}
      className="grid gap-4 rounded-lg border p-3"
    >
      <p className="font-medium">Ajouter une taille</p>
      <FormError message={errors.form} />
      <VariantFields
        key={fieldsKey}
        defaults={{
          sizeValue: null,
          sizeType,
          sortOrder: nextSortOrder,
          totalQty: 0,
          colors: defaultColors,
        }}
        errors={errors}
        colours={availableColours}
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
