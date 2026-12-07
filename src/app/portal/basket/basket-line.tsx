"use client";

import { cn } from "cn";
import { MinusIcon, PlusIcon, ShirtIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useHydrated } from "@/components/use-hydrated";
import type { BasketLine } from "@/lib/basket/basket";
import type { BasketAvailabilityLine } from "@/lib/basket/basket-availability";
import { availableCountLabel } from "@/lib/catalogue/messages";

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
  const name = known?.costumeModelName ?? line.costumeModelName;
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
        <span
          aria-hidden="true"
          className="hidden size-13 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground sm:flex lg:size-16"
        >
          <ShirtIcon className="size-6" />
        </span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-sm font-semibold break-words lg:text-[15px]">
            {name}
          </span>
          <span className="text-xs text-muted-foreground">
            Taille {label}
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
        <QuantityStepper line={line} pending={pending} onCommit={onQuantity} />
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
// least 44 by 44 px.
function QuantityStepper({
  line,
  pending,
  onCommit,
}: {
  line: BasketLine;
  pending: boolean;
  onCommit: (quantity: number) => void;
}) {
  const id = useId();
  const hydrated = useHydrated();
  const [draft, setDraft] = useState(String(line.quantity));
  const disabled = pending || !hydrated;

  useEffect(() => {
    setDraft(String(line.quantity));
  }, [line.quantity]);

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
        value={draft}
        disabled={disabled}
        onChange={(event) => {
          const value = event.currentTarget.value;
          setDraft(value);
          const quantity = Number(value);
          if (Number.isInteger(quantity) && quantity >= 1) {
            onCommit(quantity);
          }
        }}
        onBlur={() => setDraft(String(line.quantity))}
        className="h-11 w-14 text-center text-base [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <Button
        type="button"
        variant="secondary"
        size="icon-lg"
        aria-label="Augmenter la quantité"
        disabled={disabled}
        onClick={() => onCommit(line.quantity + 1)}
        className="size-11 rounded-xl"
      >
        <PlusIcon />
      </Button>
    </div>
  );
}
