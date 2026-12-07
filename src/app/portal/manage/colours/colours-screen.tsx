"use client";

import {
  BanIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useId, useRef, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ColourSwatch } from "@/components/colour-swatch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { ListFilterForm } from "@/components/list-filter-form";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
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
const defaultHex = "#000000";

export function ColoursScreen({
  listKey,
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  nextSortOrder,
  active,
}: {
  // A fresh read mounts a new list; the add form sits outside it so a refresh
  // after a card's action keeps a name and a swatch being chosen.
  listKey: string;
  initialItems: ColourSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: ColourFilters;
  nextSortOrder: number;
  active: boolean;
}) {
  return (
    <div className="grid gap-4">
      <AddColour nextSortOrder={nextSortOrder} />

      <div className="grid gap-3 rounded-2xl border border-border bg-card p-3">
        <ListFilterForm
          key={JSON.stringify(filters)}
          action={base}
          search={filters.search}
          searchPlaceholder="Nom de la couleur"
          selects={[
            {
              name: "state",
              label: "Statut",
              value: filters.state === "active" ? "" : filters.state,
              options: [
                { value: "", label: "Actives" },
                { value: "deactivated", label: "Désactivées" },
                { value: "all", label: "Toutes" },
              ],
            },
          ]}
          active={active}
        />
      </div>

      <ColoursList
        key={listKey}
        initialItems={initialItems}
        initialNextCursor={initialNextCursor}
        loadedPages={loadedPages}
        filters={filters}
        active={active}
      />
    </div>
  );
}

function ColoursList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  active,
}: {
  initialItems: ColourSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: ColourFilters;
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
    <section className="grid gap-3" aria-label="Couleurs">
      <p className="text-[13px] text-muted-foreground" aria-live="polite">
        {list.items.length} couleur{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>
      {list.items.length === 0 ? (
        <EmptyState active={active} />
      ) : (
        <ul className="grid grid-cols-2 items-start gap-2 lg:grid-cols-[repeat(auto-fill,minmax(190px,1fr))] lg:gap-3">
          {list.items.map((colour) => (
            <ColourCard key={colour.id} colour={colour} />
          ))}
        </ul>
      )}
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </section>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <div className="grid gap-1 rounded-2xl border border-border bg-card p-6 text-center">
      <p className="font-medium">
        {active
          ? "Aucune couleur ne correspond à cette recherche."
          : "Aucune couleur pour l’instant."}
      </p>
      {active ? (
        <p>
          <Link href={base} className="text-sm underline">
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function modelCountLabel(count: number) {
  if (count === 0) {
    return "Aucun costume ne porte cette couleur.";
  }
  return `${count} costume${count > 1 ? "s" : ""} porte${count > 1 ? "nt" : ""} cette couleur.`;
}

// The card's own count, short enough for a two-column phone grid. The dialogs
// keep the sentence.
function modelCountShortLabel(count: number) {
  if (count === 0) {
    return "Aucun costume";
  }
  return `${count} costume${count > 1 ? "s" : ""}`;
}

function AddColour({ nextSortOrder }: { nextSortOrder: number }) {
  const hydrated = useHydrated();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [hex, setHex] = useState(defaultHex);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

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
      // The action refreshes the screen: reset with that fresh render, so a
      // reader cannot type while the previous list is still shown.
      closeInTransition(() => {
        setPending(false);
        setHex(defaultHex);
        formRef.current?.reset();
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
    const data = new FormData(event.currentTarget);
    const parsed = colourSchema.safeParse({
      name: data.get("name"),
      hex,
      // The list appends a new colour after the ones it already has; the order
      // stays editable in the row's dialog.
      sortOrder: nextSortOrder,
    });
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

  const nameId = `${id}new-name`;
  const nameErrorId = `${nameId}-error`;
  const hexId = `${id}new-hex`;
  const hexErrorId = `${hexId}-error`;

  return (
    <form
      ref={formRef}
      method="post"
      noValidate
      onSubmit={submit}
      aria-busy={pending}
      className="grid gap-2"
    >
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-1.5">
        <span className="relative">
          <ColourSwatch
            hex={hex}
            className="pointer-events-none absolute inset-0 m-auto size-8 rounded-[10px]"
          />
          <Label htmlFor={hexId} className="sr-only">
            Nuance
          </Label>
          <Input
            id={hexId}
            name="hex"
            type="color"
            value={hex}
            disabled={!hydrated || pending}
            onChange={(event) => setHex(event.currentTarget.value)}
            aria-invalid={errors.hex ? true : undefined}
            aria-describedby={errors.hex ? hexErrorId : undefined}
            className="size-11 cursor-pointer rounded-[12px] border-0 bg-transparent p-1"
          />
        </span>
        <Label htmlFor={nameId} className="sr-only">
          Nom de la couleur
        </Label>
        <Input
          id={nameId}
          name="name"
          placeholder="Nouvelle couleur"
          autoComplete="off"
          autoCapitalize="sentences"
          maxLength={50}
          disabled={!hydrated || pending}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? nameErrorId : undefined}
          className="h-11 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0"
        />
        <Button
          type="submit"
          aria-label="Ajouter la couleur"
          className="h-11 shrink-0 px-4"
          disabled={!hydrated || pending}
        >
          <PlusIcon aria-hidden="true" />
          {pending ? (
            "Ajout…"
          ) : (
            <>
              <span className="lg:hidden">Ajouter</span>
              <span className="hidden lg:inline">Ajouter la couleur</span>
            </>
          )}
        </Button>
      </div>
      <FieldError id={nameErrorId} message={errors.name} />
      <FieldError id={hexErrorId} message={errors.hex} />
      <FormError message={errors.form} />
    </form>
  );
}

// The three fields of a colour, shared by each row's edit dialog.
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

function ColourCard({ colour }: { colour: ColourSummary }) {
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
      className="flex items-center gap-2 rounded-[14px] border border-border bg-card p-2.5 lg:gap-3 lg:p-3"
    >
      <ColourSwatch
        hex={colour.hex}
        className="size-8 rounded-[9px] lg:size-10 lg:rounded-xl"
      />
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-[13px] font-semibold break-words lg:text-sm">
          {colour.name}
        </span>
        <span className="text-[11px] text-muted-foreground lg:text-xs">
          {modelCountShortLabel(colour.modelCount)}
        </span>
        {colour.deactivated ? (
          <StatusBadge tone="neutral" className="mt-1 self-start">
            Désactivée
          </StatusBadge>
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
          <span className="sr-only">
            {`Actions pour la couleur ${colour.name}`}
          </span>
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
