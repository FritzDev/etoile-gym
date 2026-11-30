"use client";

import { type FormEvent, useState } from "react";
import { FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import type { VariantSummary } from "@/lib/catalogue";
import {
  type CatalogueErrors,
  catalogueFieldErrors,
  variantUpdateSchema,
} from "@/lib/catalogue-schemas";
import {
  archiveVariant,
  restoreVariant,
  type UpdateVariantResult,
  updateVariant,
} from "../actions";
import { VariantFields } from "../catalogue-fields";
import {
  labelTakenMessage,
  notEnoughAvailableMessage,
  refusalMessage,
  sizeTypeLabels,
} from "../messages";

type Errors = CatalogueErrors & { form?: string };

export function VariantCard({ variant }: { variant: VariantSummary }) {
  const hydrated = useHydrated();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [changingArchive, setChangingArchive] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [archiveError, setArchiveError] = useState<string>();

  useLeaveScreen(() => {
    setEditing(false);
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
    const parsed = variantUpdateSchema.safeParse({
      ...Object.fromEntries(new FormData(event.currentTarget)),
      variantId: variant.id,
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(catalogueFieldErrors(parsed.error), message);
      return;
    }

    setSaving(true);
    setErrors({});
    let result: UpdateVariantResult;
    try {
      result = await updateVariant(parsed.data);
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    setSaving(false);
    if (result.status === "updated") {
      setEditing(false);
      toast.add({ title: "Taille enregistrée.", type: "success" });
    } else if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "");
    } else if (result.status === "not-enough-available") {
      const message = notEnoughAvailableMessage(result.outQty);
      fail({ form: message }, message);
    } else if (result.status === "label-taken") {
      const message = labelTakenMessage(result);
      fail({ label: message, form: message }, message);
    } else if (
      result.status !== "signed-out" &&
      result.status !== "forbidden"
    ) {
      const message = refusalMessage(result.status);
      fail({ form: message }, message);
    }
  }

  async function changeArchive() {
    setChangingArchive(true);
    setArchiveError(undefined);
    let result: Awaited<ReturnType<typeof archiveVariant>>;
    try {
      result = await (variant.archived ? restoreVariant : archiveVariant)({
        variantId: variant.id,
      });
    } catch {
      const message = refusalMessage("failed");
      setChangingArchive(false);
      setArchiveError(message);
      toast.add({ title: message, type: "error" });
      return;
    }
    if (leaveWithoutAccess(result.status)) {
      return;
    }

    setChangingArchive(false);
    if (result.status === (variant.archived ? "restored" : "archived")) {
      toast.add({
        title: variant.archived ? "Taille restaurée." : "Taille archivée.",
        type: "success",
      });
    } else if (
      result.status !== "signed-out" &&
      result.status !== "forbidden"
    ) {
      const message = refusalMessage(result.status);
      setArchiveError(message);
      toast.add({ title: message, type: "error" });
    }
  }

  return (
    <li className="grid gap-3 rounded-lg border p-3">
      <div className="grid gap-1">
        <p className="font-medium break-words">{variant.label}</p>
        <p className="text-sm text-muted-foreground">
          {sizeTypeLabels[variant.sizeType]} · Ordre {variant.sortOrder}
        </p>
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
              label: variant.label,
              sizeType: variant.sizeType,
              sortOrder: variant.sortOrder,
              totalQty: variant.totalQty,
            }}
            errors={errors}
            previousTotal={variant.totalQty}
          />
          <p className="text-sm text-muted-foreground">
            La différence avec le stock total est appliquée au disponible. Une
            taille ne peut pas descendre sous ce qui est déjà réservé.
          </p>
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
            onClick={() => setEditing(true)}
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
