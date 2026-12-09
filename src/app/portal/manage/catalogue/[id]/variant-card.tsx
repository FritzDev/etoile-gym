"use client";

import { type FormEvent, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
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
import { sizeTypeLabels } from "@/lib/catalogue/costume-labels";
import {
  editLabelTakenMessage,
  notEnoughAvailableMessage,
  refusalMessage,
} from "@/lib/catalogue/messages";
import { archiveVariant, restoreVariant, updateVariant } from "../actions";
import { VariantFields } from "../catalogue-fields";
import { runAction } from "../run-action";

type Errors = CatalogueErrors & { form?: string };

// What the control that started the action meant to do. The dialog asks to
// archive; the card's one-tap branch restores.
type Intent = "archive" | "restore";

export function VariantCard({ variant }: { variant: VariantSummary }) {
  const hydrated = useHydrated();
  const [editing, setEditing] = useState(false);
  // The total the form showed when editing started. A refresh while the form
  // is open must not move it: the admin asked for a difference, not a total.
  const [previousTotal, setPreviousTotal] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [changingArchive, setChangingArchive] = useState<Intent>();
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [archiveError, setArchiveError] = useState<string>();

  useLeaveScreen(() => {
    setEditing(false);
    setPreviousTotal(undefined);
    setErrors({});
    setArchiveError(undefined);
    setConfirmingArchive(false);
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
        if (result.status === "updated") {
          closeInTransition(() => {
            setSaving(false);
            setEditing(false);
            setPreviousTotal(undefined);
          });
          toast.add({ title: "Taille enregistrée.", type: "success" });
        } else if (result.status === "invalid-fields") {
          fail(result.errors, Object.values(result.errors)[0] ?? "");
        } else if (result.status === "not-enough-available") {
          const message = notEnoughAvailableMessage(result.outQty);
          fail({ form: message }, message);
        } else if (result.status === "size-taken") {
          const message = editLabelTakenMessage(result);
          fail({ form: message }, message);
        } else {
          const message = refusalMessage(result.status);
          fail({ form: message }, message);
        }
      },
      (message) => fail({ form: message }, message),
    );
  }

  function finishArchive() {
    closeInTransition(() => {
      setChangingArchive(undefined);
      setConfirmingArchive(false);
    });
  }

  // The intent comes from the control that started the action, not from the
  // current prop: a fresh render can turn `archived` true under an open
  // confirmation, whose button still means « Archiver ».
  async function changeArchive(intent: Intent) {
    setChangingArchive(intent);
    setArchiveError(undefined);
    await runAction(
      () =>
        (intent === "archive" ? archiveVariant : restoreVariant)({
          variantId: variant.id,
        }),
      (result) => {
        finishArchive();
        if (result.status === "restored" || result.status === "archived") {
          toast.add({
            title:
              intent === "archive" ? "Taille archivée." : "Taille restaurée.",
            type: "success",
          });
        } else {
          const message = refusalMessage(result.status);
          setArchiveError(message);
          toast.add({ title: message, type: "error" });
        }
      },
      (message) => {
        finishArchive();
        setArchiveError(message);
        toast.add({ title: message, type: "error" });
      },
    );
  }

  return (
    <li className="grid gap-3 rounded-2xl border border-border bg-card p-3.5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-4">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className="font-medium break-words">{variant.label}</p>
          <span className="text-xs text-muted-foreground">
            · {sizeTypeLabels[variant.sizeType]}
          </span>
          {variant.archived ? (
            <span className="text-xs text-muted-foreground">Archivée</span>
          ) : null}
        </div>

        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-xs text-muted-foreground">Stock total</dt>
            <dd className="font-semibold" data-quantity="total">
              {variant.totalQty}
            </dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-xs text-muted-foreground">Disponible</dt>
            <dd className="font-semibold" data-quantity="available">
              {variant.availableQty}
            </dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-xs text-muted-foreground">En réservation</dt>
            <dd className="font-semibold" data-quantity="out">
              {variant.outQty}
            </dd>
          </div>
        </dl>
      </div>

      <FormError message={archiveError} />

      {editing ? (
        <form
          method="post"
          noValidate
          onSubmit={save}
          className="grid gap-3 lg:col-span-2"
        >
          <FormError message={errors.form} />
          <VariantFields
            defaults={{
              sizeValue: variant.sizeValue,
              sizeType: variant.sizeType,
              sortOrder: variant.sortOrder,
              totalQty: variant.totalQty,
            }}
            errors={errors}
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
        <div className="grid gap-2 sm:grid-cols-2 lg:w-56 lg:grid-cols-1">
          <Button
            variant="outline"
            className="h-11"
            disabled={!hydrated || changingArchive !== undefined}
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
                : "h-11 border-status-danger-border text-status-danger-foreground hover:bg-status-danger hover:text-status-danger-foreground"
            }
            disabled={!hydrated || changingArchive !== undefined}
            onClick={() =>
              variant.archived
                ? void changeArchive("restore")
                : setConfirmingArchive(true)
            }
          >
            {changingArchive === "restore"
              ? "Restauration…"
              : changingArchive === "archive"
                ? "Archivage…"
                : variant.archived
                  ? "Restaurer la taille"
                  : "Archiver la taille"}
          </Button>
        </div>
      )}

      {/* Always mounted, so an archive of a size that stays listed closes the
          sheet instead of tearing it out with the card. */}
      <ConfirmDialog
        open={confirmingArchive}
        title="Archiver cette taille ?"
        message="Elle disparaît du catalogue et ne peut plus être réservée. Son stock, son historique et les réservations en cours ne changent pas. Vous pourrez la restaurer."
        subject={variant.label}
        confirmLabel="Archiver la taille"
        tone="danger"
        pending={changingArchive !== undefined}
        onConfirm={() => void changeArchive("archive")}
        onCancel={() => setConfirmingArchive(false)}
      />
    </li>
  );
}
