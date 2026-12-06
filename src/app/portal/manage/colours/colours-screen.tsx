"use client";

import {
  BanIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
} from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ColourSwatch } from "@/components/colour-swatch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import type { ColourFilters, ColourSummary } from "@/lib/catalogue/colour-list";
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
import { listHref } from "@/lib/core/list-url";
import { ListMore, useListPages } from "../../list-pages";
import { loadColoursPage } from "../../list-pages.actions";
import {
  type CreateColourResult,
  createColour,
  deactivateColour,
  reactivateColour,
  updateColour,
} from "./actions";

type Errors = ColourErrors & { form?: string };

const base = "/portal/manage/colours";

export function ColoursScreen({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  nextSortOrder,
  active,
}: {
  initialItems: ColourSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: ColourFilters;
  nextSortOrder: number;
  active: boolean;
}) {
  const query = {
    q: filters.search || undefined,
    state: filters.state !== "active" ? filters.state : undefined,
  };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<ColourSummary>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) => loadColoursPage({ cursor, filters }),
    pageHref: href,
    storageKey: `colours:${JSON.stringify(query)}`,
    failedMessage: "La suite des couleurs n’a pas pu se charger.",
  });

  return (
    <div className="grid gap-3">
      <AddColour nextSortOrder={nextSortOrder} />

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold text-primary">
            Couleurs
          </h2>
          <CardDescription>
            Elles sont proposées dans les costumes et le filtre du catalogue.
            Une couleur désactivée reste sur les costumes qui l’ont.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {list.items.length} couleur{list.items.length > 1 ? "s" : ""}
            {list.nextCursor === null ? "" : " affichées"}
          </p>
          {list.items.length === 0 ? (
            <p className="text-muted-foreground">
              {active
                ? "Aucune couleur ne correspond à cette recherche."
                : "Aucune couleur pour l’instant."}
            </p>
          ) : (
            <ul className="grid gap-2">
              {list.items.map((colour) => (
                <ColourRow key={colour.id} colour={colour} />
              ))}
            </ul>
          )}
          <ListMore list={list} nextHref={href(list.pages + 1)} />
        </CardContent>
      </Card>
    </div>
  );
}

function modelCountLabel(count: number) {
  if (count === 0) {
    return "Aucun costume ne porte cette couleur.";
  }
  return `${count} costume${count > 1 ? "s" : ""} porte${count > 1 ? "nt" : ""} cette couleur.`;
}

// The three fields of a colour, shared by the creation form and each edit
// dialog.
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

function AddColour({ nextSortOrder }: { nextSortOrder: number }) {
  const hydrated = useHydrated();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  useLeaveScreen(() => {
    setOpen(false);
    setErrors({});
  });

  function close() {
    setOpen(false);
    setErrors({});
  }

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
      // The action refreshes the screen: close with that fresh render, so a
      // reader cannot type in the filter below while it is still pending.
      closeInTransition(() => {
        setPending(false);
        close();
      });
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
      apply(await createColour(parsed.data));
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
    }
  }

  return (
    <>
      <Button
        type="button"
        className="h-11 w-full"
        disabled={!hydrated}
        onClick={() => setOpen(true)}
      >
        <PlusIcon aria-hidden="true" />
        Ajouter une couleur
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setOpen(true);
            setErrors({});
          } else if (!pending) {
            close();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle couleur</DialogTitle>
            <DialogDescription>
              Le nom est unique, sans tenir compte des majuscules ni des
              accents.
            </DialogDescription>
          </DialogHeader>
          <form
            method="post"
            noValidate
            onSubmit={submit}
            className="grid gap-3"
          >
            <FormError message={errors.form} />
            <ColourFields
              id={`${id}new-`}
              defaults={{ name: "", hex: "#000000", sortOrder: nextSortOrder }}
              errors={errors}
              disabled={!hydrated}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="submit"
                className="h-11"
                disabled={!hydrated || pending}
              >
                {pending ? "Création…" : "Créer la couleur"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={pending}
                onClick={close}
              >
                Annuler
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ColourRow({ colour }: { colour: ColourSummary }) {
  const hydrated = useHydrated();
  const id = useId();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useLeaveScreen(() => {
    setErrors({});
    setEditing(false);
    setConfirming(false);
  });

  function edit(next: boolean) {
    if (!next && pending) {
      return;
    }
    setEditing(next);
    setErrors({});
  }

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
      if (result.status === "updated") {
        closeInTransition(() => {
          setPending(false);
          setEditing(false);
        });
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
    try {
      const result = reactivate
        ? await reactivateColour({ colourId: colour.id })
        : await deactivateColour({ colourId: colour.id });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      if (result.status === "deactivated") {
        closeInTransition(() => {
          setPending(false);
          setConfirming(false);
        });
        toast.add({ title: colourDeactivatedMessage, type: "warning" });
      } else if (result.status === "reactivated") {
        closeInTransition(() => {
          setPending(false);
          setConfirming(false);
        });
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
        closeInTransition(() => setConfirming(false));
      }
    } catch {
      const message = refusalMessage("failed");
      fail({ form: message }, message);
      closeInTransition(() => setConfirming(false));
    }
  }

  return (
    <li
      data-colour={colour.id}
      className="flex items-center gap-2 rounded-lg border p-3"
    >
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-medium break-words">
          <ColourSwatch hex={colour.hex} />
          {colour.name}
        </p>
        <p className="text-sm text-muted-foreground">
          {modelCountLabel(colour.modelCount)}
        </p>
        {colour.deactivated ? (
          <StatusBadge tone="neutral">Désactivée</StatusBadge>
        ) : null}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={!hydrated}
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              className="size-11 shrink-0"
            />
          }
        >
          <MoreHorizontalIcon aria-hidden="true" />
          <span className="sr-only">{`Actions pour la couleur ${colour.name}`}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem className="h-11" onClick={() => setEditing(true)}>
            <PencilIcon aria-hidden="true" />
            Modifier
          </DropdownMenuItem>
          {colour.deactivated ? (
            <DropdownMenuItem
              className="h-11"
              onClick={() => void changeState(true)}
            >
              <RotateCcwIcon aria-hidden="true" />
              Réactiver
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              variant="destructive"
              className="h-11"
              onClick={() => setConfirming(true)}
            >
              <BanIcon aria-hidden="true" />
              Désactiver
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={editing} onOpenChange={edit}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-words">
              Modifier la couleur
            </DialogTitle>
            <DialogDescription>
              Le nom est unique, sans tenir compte des majuscules ni des
              accents.
            </DialogDescription>
          </DialogHeader>
          <form method="post" noValidate onSubmit={save} className="grid gap-3">
            <FormError message={errors.form} />
            <ColourFields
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
              {modelCountLabel(colour.modelCount)}
            </p>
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
                variant="outline"
                className="h-11"
                disabled={pending}
                onClick={() => edit(false)}
              >
                Annuler
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirming}
        title="Désactiver cette couleur ?"
        message="Elle ne sera plus proposée. Les costumes qui l’ont la gardent."
        subject={colour.name}
        detail={modelCountLabel(colour.modelCount)}
        confirmLabel="Désactiver la couleur"
        tone="danger"
        pending={pending}
        onConfirm={() => void changeState(false)}
        onCancel={() => setConfirming(false)}
      />
    </li>
  );
}
