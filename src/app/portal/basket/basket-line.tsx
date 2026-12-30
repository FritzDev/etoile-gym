"use client";

import { cn } from "cn";
import { MinusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Hint } from "@/components/hint";
import { ModelPhoto } from "@/components/model-photo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import {
  type BasketLine,
  maximumBasketLineQuantity,
} from "@/lib/basket/basket";
import type { BasketAvailabilityLine } from "@/lib/basket/basket-availability";
import { availableCountLabel } from "@/lib/catalogue/messages";
import { labelWithSizeWord } from "@/lib/catalogue/sizes";

// Why a typed quantity was lowered to the stock the read answered.
function quantityCappedMessage(max: number, available: number) {
  return available > 0
    ? `Quantité ramenée à ${max} : il n’en reste que ${available}.`
    : `Quantité ramenée à ${max} : aucune pièce n’est disponible. Vous pouvez retirer cette taille.`;
}

// One size the coach put in the basket: what it is, what is left, the quantity
// with its stepper and the way to remove it. Nothing here writes stock; the
// quantities only leave the phone at confirmation (stock rule 10).
export function BasketLineRow({
  line,
  known,
  loading,
  pending,
  onQuantity,
  onRemove,
}: {
  line: BasketLine;
  known?: BasketAvailabilityLine;
  // A read is running: a line it has not answered for yet is being read, not
  // unknown.
  loading: boolean;
  pending: boolean;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const available = known?.availableQty;
  const excessive = available !== undefined && line.quantity > available;
  const unavailable = known !== undefined && !known.bookable;
  const name = known?.articleModelName ?? line.articleModelName;
  const label = known?.label ?? line.label;

  return (
    <li
      data-basket-line={line.variantId}
      data-excessive={excessive ? "true" : undefined}
      className={cn(
        "grid gap-2 border-b border-border px-3.5 py-3 last:border-b-0",
        excessive && "bg-status-danger/30",
      )}
    >
      <div className="flex items-start gap-3">
        <ModelPhoto
          photoKey={known?.photoKey ?? null}
          className="size-13 shrink-0 rounded-xl lg:size-16"
        />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-sm font-semibold break-words lg:text-[15px]">
            {name}
          </span>
          <span className="text-xs text-muted-foreground">
            {labelWithSizeWord(label)}
            {available === undefined || unavailable
              ? null
              : ` · ${availableCountLabel(available, null)}`}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          onClick={onRemove}
          disabled={pending}
          aria-label={`Retirer ${name} ${label}`}
          className="size-11 shrink-0 text-muted-foreground"
        >
          <Trash2Icon />
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 lg:pl-19">
        <QuantityStepper
          line={line}
          available={available}
          pending={pending}
          onCommit={onQuantity}
        />
        {unavailable ? (
          <span className="text-right text-sm text-status-danger-foreground">
            Cette taille n’est plus disponible.
          </span>
        ) : known === undefined ? (
          <span className="text-right text-sm text-muted-foreground">
            {loading ? "Lecture du stock…" : "Stock inconnu"}
          </span>
        ) : null}
      </div>

      {excessive ? (
        <p className="text-sm text-status-danger-foreground">
          Vous en demandez {line.quantity}, il n’en reste que {available}.
        </p>
      ) : null}
      {unavailable ? (
        <Hint tone="warning">
          Confirmez : cette ligne ne sera pas réservée et quittera le panier.
        </Hint>
      ) : null}
    </li>
  );
}

// A stepper rather than a bare number: a coach on a phone changes a quantity
// with the thumb, and the field still accepts a typed value. Every target is at
// least 44 by 44 px. With a known stock the stepper and the field stop at what
// is available; without one they leave the line alone.
function QuantityStepper({
  line,
  available,
  pending,
  onCommit,
}: {
  line: BasketLine;
  available?: number;
  pending: boolean;
  onCommit: (quantity: number) => void;
}) {
  const id = useId();
  const hydrated = useHydrated();
  const [draft, setDraft] = useState(String(line.quantity));
  const disabled = pending || !hydrated;
  const max =
    available === undefined ? undefined : maximumBasketLineQuantity(available);
  // An over-stock line keeps its warning until the coach lowers it: the field
  // shows what is stored, never what the stock now says.
  const atMax = max !== undefined && line.quantity >= max;

  useEffect(() => {
    setDraft(String(line.quantity));
  }, [line.quantity]);

  function commitTyped(value: string) {
    const quantity = Number(value);
    if (!Number.isInteger(quantity) || quantity < 1) {
      return;
    }
    if (max === undefined) {
      onCommit(quantity);
      return;
    }
    const capped = Math.min(quantity, max);
    if (capped !== quantity) {
      // Show the value that is stored straight away, and say why it changed.
      // One id per line: typing « 5 », « 50 », « 500 » replaces the message
      // instead of stacking the same warning three times.
      setDraft(String(capped));
      toast.add({
        id: `basket-line-cap-${line.variantId}`,
        title: quantityCappedMessage(capped, available ?? 0),
        type: "warning",
      });
    }
    onCommit(capped);
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="secondary"
        size="icon-lg"
        aria-label="Diminuer la quantité"
        disabled={disabled || line.quantity <= 1}
        onClick={() => onCommit(Math.max(1, line.quantity - 1))}
        className="size-11 rounded-xl"
      >
        <MinusIcon />
      </Button>
      <Input
        id={`${id}quantity`}
        aria-label="Quantité"
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        value={draft}
        disabled={disabled}
        onChange={(event) => {
          const value = event.currentTarget.value;
          setDraft(value);
          commitTyped(value);
        }}
        onBlur={() => setDraft(String(line.quantity))}
        className="h-11 w-14 text-center text-base [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <Button
        type="button"
        variant="secondary"
        size="icon-lg"
        aria-label="Augmenter la quantité"
        disabled={disabled || atMax}
        onClick={() =>
          onCommit(
            max === undefined
              ? line.quantity + 1
              : Math.min(line.quantity + 1, max),
          )
        }
        className="size-11 rounded-xl"
      >
        <PlusIcon />
      </Button>
    </div>
  );
}
