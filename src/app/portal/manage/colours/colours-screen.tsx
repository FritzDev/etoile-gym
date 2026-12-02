"use client";

import { type FormEvent, useId, useState } from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { ConfirmStep } from "@/components/confirm-step";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import type { ColourSummary } from "@/lib/catalogue/colour-list";
import {
  type ColourErrors,
  colourFieldErrors,
  colourSchema,
} from "@/lib/catalogue/colour-schemas";
import {
  colourCreatedMessage,
  colourDeactivatedMessage,
  colourNameTakenMessage,
  colourReactivatedMessage,
  colourRefusalMessage,
  colourUpdatedMessage,
} from "@/lib/catalogue/messages";
import {
  type CreateColourResult,
  createColour,
  deactivateColour,
  reactivateColour,
  updateColour,
} from "./actions";

type Errors = ColourErrors & { form?: string };

export function ColoursScreen({ colours }: { colours: ColourSummary[] }) {
  const active = colours.filter((colour) => !colour.deactivated);
  const deactivated = colours.filter((colour) => colour.deactivated);
  const nextSortOrder =
    colours.reduce(
      (highest, colour) => Math.max(highest, colour.sortOrder),
      -1,
    ) + 1;

  return (
    <div className="grid gap-3">
      <NewColourCard nextSortOrder={nextSortOrder} />

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold text-primary">
            Couleurs actives
          </h2>
          <CardDescription>
            Elles sont proposées dans les tailles et le filtre du catalogue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {active.length === 0 ? (
            <p className="text-muted-foreground">
              Aucune couleur active pour l’instant.
            </p>
          ) : (
            <ul className="grid gap-2">
              {active.map((colour) => (
                <ColourRow key={colour.id} colour={colour} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {deactivated.length > 0 ? (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold text-primary">
              Couleurs désactivées
            </h2>
            <CardDescription>
              Elles ne sont plus proposées, mais les tailles qui les ont les
              gardent.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {deactivated.map((colour) => (
                <ColourRow key={colour.id} colour={colour} />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

// The three fields of a colour, shared by the creation form and each row.
function ColourFields({
  id,
  defaults,
  errors,
  disabled,
}: {
  id: string;
  defaults: { name: string; hex: string; sortOrder: number };
  errors: Errors;
  disabled?: boolean;
}) {
  const nameId = `${id}name`;
  const hexId = `${id}hex`;
  const sortOrderId = `${id}sort-order`;
  const [hex, setHex] = useState(defaults.hex);

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={nameId}>Nom de la couleur</Label>
        <Input
          id={nameId}
          name="name"
          defaultValue={defaults.name}
          autoComplete="off"
          autoCapitalize="sentences"
          maxLength={50}
          className="h-11"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
        />
        <FieldError id={`${nameId}-error`} message={errors.name} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={hexId}>Nuance</Label>
        <div className="flex items-center gap-3">
          <ColourSwatch hex={hex} className="size-8" />
          <Input
            id={hexId}
            name="hex"
            type="color"
            value={hex}
            disabled={disabled}
            onChange={(event) => setHex(event.currentTarget.value)}
            className="h-11 w-20 p-1"
            aria-invalid={errors.hex ? true : undefined}
            aria-describedby={errors.hex ? `${hexId}-error` : undefined}
          />
          <span className="text-sm text-muted-foreground">{hex}</span>
        </div>
        <FieldError id={`${hexId}-error`} message={errors.hex} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={sortOrderId}>Ordre</Label>
        <Input
          id={sortOrderId}
          name="sortOrder"
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          defaultValue={defaults.sortOrder}
          disabled={disabled}
          className="h-11"
          aria-invalid={errors.sortOrder ? true : undefined}
          aria-describedby={
            errors.sortOrder ? `${sortOrderId}-error` : undefined
          }
        />
        <FieldError id={`${sortOrderId}-error`} message={errors.sortOrder} />
      </div>
    </>
  );
}

function NewColourCard({ nextSortOrder }: { nextSortOrder: number }) {
  const hydrated = useHydrated();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  // Remounting the fields clears them, including the swatch held in state:
  // reset() alone leaves that state on the colour just created.
  const [formKey, setFormKey] = useState(0);

  useLeaveScreen(() => setErrors({}));

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  function apply(result: CreateColourResult) {
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "created") {
      setPending(false);
      setFormKey((key) => key + 1);
      toast.add({ title: colourCreatedMessage, type: "success" });
    } else if (result.status === "invalid-fields") {
      fail(result.errors, Object.values(result.errors)[0] ?? "");
    } else if (result.status === "name-taken") {
      const message = colourNameTakenMessage(result.deactivated);
      fail({ name: message }, message);
    } else if (result.status === "invalid" || result.status === "failed") {
      const message = refusalMessage(result.status);
      fail({ form: message }, message);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = event.currentTarget;
    const parsed = colourSchema.safeParse(
      Object.fromEntries(new FormData(current)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(colourFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      apply(await createColour(parsed.data));
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold text-primary">
          Nouvelle couleur
        </h2>
        <CardDescription>
          Le nom est unique, sans tenir compte des majuscules ni des accents.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" noValidate onSubmit={submit} className="grid gap-3">
          <FormError message={errors.form} />
          <ColourFields
            key={formKey}
            id={`${id}new-`}
            defaults={{ name: "", hex: "#000000", sortOrder: nextSortOrder }}
            errors={errors}
            disabled={!hydrated}
          />
          <Button
            type="submit"
            className="h-11 w-full"
            disabled={!hydrated || pending}
          >
            {pending ? "Création…" : "Créer la couleur"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function ColourRow({ colour }: { colour: ColourSummary }) {
  const hydrated = useHydrated();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [deactivating, setDeactivating] = useState(false);

  useLeaveScreen(() => {
    setErrors({});
    setDeactivating(false);
  });

  function fail(found: Errors, message: string) {
    setPending(false);
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = colourSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "";
      fail(colourFieldErrors(parsed.error), message);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      const result = await updateColour({
        colourId: colour.id,
        ...parsed.data,
      });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      setPending(false);
      if (result.status === "updated") {
        toast.add({ title: colourUpdatedMessage, type: "success" });
      } else if (result.status === "invalid-fields") {
        fail(result.errors, Object.values(result.errors)[0] ?? "");
      } else if (result.status === "name-taken") {
        const message = colourNameTakenMessage(result.deactivated);
        fail({ name: message }, message);
      } else if (result.status === "not-found") {
        const message = colourRefusalMessage(result.status);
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

  async function changeState(reactivate: boolean) {
    setPending(true);
    setErrors({});
    setDeactivating(false);
    try {
      const result = reactivate
        ? await reactivateColour({ colourId: colour.id })
        : await deactivateColour({ colourId: colour.id });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      setPending(false);
      if (result.status === "deactivated") {
        toast.add({ title: colourDeactivatedMessage, type: "warning" });
      } else if (result.status === "reactivated") {
        toast.add({ title: colourReactivatedMessage, type: "success" });
      } else if (
        result.status === "invalid" ||
        result.status === "failed" ||
        result.status === "not-found" ||
        result.status === "already-deactivated" ||
        result.status === "not-deactivated"
      ) {
        const message =
          result.status === "invalid" || result.status === "failed"
            ? refusalMessage(result.status)
            : colourRefusalMessage(result.status);
        fail({ form: message }, message);
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  return (
    <li data-colour={colour.id} className="grid gap-3 rounded-lg border p-3">
      <p className="flex items-center gap-2 font-medium break-words">
        <ColourSwatch hex={colour.hex} />
        {colour.name}
      </p>
      <form method="post" noValidate onSubmit={save} className="grid gap-3">
        <FormError message={errors.form} />
        <ColourFields
          // The fields are seeded once: a refresh that brings another admin's
          // change must replace them, or saving one field writes the old
          // values of the others back over it.
          key={JSON.stringify([colour.name, colour.hex, colour.sortOrder])}
          id={`${id}${colour.id}-`}
          defaults={{
            name: colour.name,
            hex: colour.hex,
            sortOrder: colour.sortOrder,
          }}
          errors={errors}
          disabled={!hydrated}
        />
        <p className="text-sm text-muted-foreground">
          {colour.variantCount === 0
            ? "Aucune taille ne porte cette couleur."
            : `${colour.variantCount} taille${colour.variantCount > 1 ? "s" : ""} porte${
                colour.variantCount > 1 ? "nt" : ""
              } cette couleur.`}
        </p>
        {deactivating ? (
          <ConfirmStep
            message={`Désactiver la couleur « ${colour.name} » ? Elle ne sera plus proposée ; les tailles qui l’ont la gardent.`}
            pending={pending}
            onConfirm={() => changeState(false)}
            onCancel={() => setDeactivating(false)}
          />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              type="submit"
              className="h-11"
              disabled={!hydrated || pending}
            >
              {pending ? "Enregistrement…" : "Enregistrer"}
            </Button>
            <Button
              type="button"
              variant={colour.deactivated ? "default" : "outline"}
              className="h-11"
              disabled={!hydrated || pending}
              onClick={() => {
                if (colour.deactivated) {
                  void changeState(true);
                } else {
                  setDeactivating(true);
                }
              }}
            >
              {colour.deactivated ? "Réactiver" : "Désactiver"}
            </Button>
          </div>
        )}
      </form>
    </li>
  );
}
