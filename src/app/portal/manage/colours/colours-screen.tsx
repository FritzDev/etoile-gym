"use client";

import {
  BanIcon,
  MoreHorizontalIcon,
  PencilIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ColourSwatch } from "@/components/colour-swatch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormError } from "@/components/form-message";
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
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { refusalMessage } from "@/lib/accounts/messages";
import type { ColourFilters, ColourSummary } from "@/lib/catalogue/colour-list";
import {
  colourFieldErrors,
  colourSchema,
} from "@/lib/catalogue/colour-schemas";
import {
  colourDeactivatedMessage,
  colourNameTakenMessage,
  colourReactivatedMessage,
  colourRefusalMessage,
  colourUpdatedMessage,
} from "@/lib/catalogue/messages";
import { listHref } from "@/lib/core/list-url";
import { ListMore, useListPages } from "../../list-pages";
import { loadColoursPage } from "../../list-pages.actions";
import { deactivateColour, reactivateColour, updateColour } from "./actions";
import { ColourFields, type ColourFormErrors } from "./colour-fields";

const base = "/portal/manage/colours";

export function ColoursScreen({
  listKey,
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  active,
}: {
  // A fresh read mounts a new list.
  listKey: string;
  initialItems: ColourSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: ColourFilters;
  active: boolean;
}) {
  return (
    <div className="grid gap-4">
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

function ColourCard({ colour }: { colour: ColourSummary }) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<ColourFormErrors>({});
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

  function fail(found: ColourFormErrors, message: string) {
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
