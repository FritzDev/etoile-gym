"use client";

import { type FormEvent, useState } from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import type { VariantSummary } from "@/lib/catalogue/catalogue";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  variantUpdateSchema,
} from "@/lib/catalogue/catalogue-schemas";
import { type ColourRef, sortColours } from "@/lib/catalogue/colors";
import { sizeTypeLabels } from "@/lib/catalogue/costume-labels";
import {
  editColorsTakenMessage,
  editLabelTakenMessage,
  notEnoughAvailableMessage,
  refusalMessage,
} from "@/lib/catalogue/messages";
import { archiveVariant, restoreVariant, updateVariant } from "../actions";
import { VariantFields } from "../catalogue-fields";
import { runAction } from "../run-action";

type Errors = CatalogueErrors & { form?: string };

export function VariantCard({
  variant,
  availableColours,
}: {
  variant: VariantSummary;
  availableColours: readonly ColourRef[];
}) {
  // An active colour is offered to every variant; a deactivated one only stays
  // on the variant that already has it, where it can be unticked.
  const colours = sortColours([
    ...availableColours,
    ...variant.colors.filter(({ active }) => !active),
  ]);
  const hydrated = useHydrated();
  const [editing, setEditing] = useState(false);
  // The total the form showed when editing started. A refresh while the form
  // is open must not move it: the admin asked for a difference, not a total.
  const [previousTotal, setPreviousTotal] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [changingArchive, setChangingArchive] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [archiveError, setArchiveError] = useState<string>();

  useLeaveScreen(() => {
    setEditing(false);
    setPreviousTotal(undefined);
    setErrors({});
    setArchiveError(undefined);
  });

  function fail(found: Errors, message: string) {
    setSaving(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = variantUpdateSchema.safeParse({
      ...Object.fromEntries(data),
      colors: data.getAll("colors"),
      variantId: variant.id,
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(catalogueFieldErrors(parsed.error), message);
      return;
    }

    setSaving(true);
    setErrors({});
    await runAction(
      () => updateVariant(parsed.data),
      (result) => {
        setSaving(false);
        if (result.status === "updated") {
          setEditing(false);
          setPreviousTotal(undefined);
          toast.add({ title: "Taille enregistrée.", type: "success" });
        } else if (result.status === "invalid-fields") {
          fail(result.errors, Object.values(result.errors)[0] ?? "");
        } else if (result.status === "not-enough-available") {
          const message = notEnoughAvailableMessage(result.outQty);
          fail({ form: message }, message);
        } else if (result.status === "size-taken") {
          const message = editLabelTakenMessage(result);
          fail({ form: message }, message);
        } else if (result.status === "colors-taken") {
          const message = editColorsTakenMessage(result);
          fail({ colors: message }, message);
        } else {
          const message = refusalMessage(result.status);
          fail({ form: message }, message);
        }
      },
      (message) => fail({ form: message }, message),
    );
  }

  async function changeArchive() {
    setChangingArchive(true);
    setArchiveError(undefined);
    await runAction(
      () =>
        (variant.archived ? restoreVariant : archiveVariant)({
          variantId: variant.id,
        }),
      (result) => {
        setChangingArchive(false);
        if (result.status === (variant.archived ? "restored" : "archived")) {
          toast.add({
            title: variant.archived ? "Taille restaurée." : "Taille archivée.",
            type: "success",
          });
        } else {
          const message = refusalMessage(result.status);
          setArchiveError(message);
          toast.add({ title: message, type: "error" });
        }
      },
      (message) => {
        setChangingArchive(false);
        setArchiveError(message);
        toast.add({ title: message, type: "error" });
      },
    );
  }

  return (
    <li className="grid gap-3 rounded-lg border p-3">
      <div className="grid gap-1">
        <p className="font-medium break-words">{variant.label}</p>
        <p className="text-sm text-muted-foreground">
          {sizeTypeLabels[variant.sizeType]} · Ordre {variant.sortOrder}
        </p>
        {variant.colors.length > 0 ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>Couleurs : </span>
            {variant.colors.map((colour, index) => (
              <span key={colour.id} className="inline-flex items-center gap-1">
                <ColourSwatch hex={colour.hex} />
                {colour.name}
                {index < variant.colors.length - 1 ? ", " : null}
              </span>
            ))}
          </p>
        ) : null}
      </div>

      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-muted-foreground">Total</dt>
          <dd className="font-medium" data-quantity="total">
            {variant.totalQty}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Disponible</dt>
          <dd className="font-medium" data-quantity="available">
            {variant.availableQty}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">En réservation</dt>
          <dd className="font-medium" data-quantity="out">
            {variant.outQty}
          </dd>
        </div>
      </dl>

      <FormError message={archiveError} />

      {editing ? (
        <form method="post" noValidate onSubmit={save} className="grid gap-3">
          <FormError message={errors.form} />
          <VariantFields
            defaults={{
              sizeValue: variant.sizeValue,
              sizeType: variant.sizeType,
              sortOrder: variant.sortOrder,
              totalQty: variant.totalQty,
              colors: variant.colors,
            }}
            errors={errors}
            colours={colours}
            previousTotal={previousTotal}
          />
          <Hint>
            La différence avec le stock total est appliquée au disponible. Une
            taille ne peut pas descendre sous ce qui est déjà réservé.
          </Hint>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="submit"
              className="h-11"
              disabled={!hydrated || saving}
            >
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={saving}
              onClick={() => {
                setEditing(false);
                setPreviousTotal(undefined);
                setErrors({});
              }}
            >
              Annuler
            </Button>
          </div>
        </form>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            variant="outline"
            className="h-11"
            disabled={!hydrated || changingArchive}
            onClick={() => {
              setPreviousTotal(variant.totalQty);
              setEditing(true);
            }}
          >
            Modifier la taille
          </Button>
          <Button
            variant="outline"
            className={
              variant.archived
                ? "h-11"
                : "h-11 border-destructive/40 text-destructive hover:text-destructive"
            }
            disabled={!hydrated || changingArchive}
            onClick={changeArchive}
          >
            {changingArchive
              ? variant.archived
                ? "Restauration…"
                : "Archivage…"
              : variant.archived
                ? "Restaurer la taille"
                : "Archiver la taille"}
          </Button>
        </div>
      )}
    </li>
  );
}
