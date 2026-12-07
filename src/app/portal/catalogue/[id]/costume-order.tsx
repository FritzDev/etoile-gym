"use client";

import { cn } from "cn";
import { MinusIcon, PlusIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Hint } from "@/components/hint";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import {
  addBasketLine,
  basketLineSchema,
  readBasket,
  writeBasket,
} from "@/lib/basket/basket";
import {
  basketFullMessage,
  basketHoldsNoStockMessage,
} from "@/lib/basket/messages";
import type { CatalogueVariant } from "@/lib/catalogue/catalogue-browse";
import { stockTone } from "@/lib/catalogue/stock-tone";
import { largestQuantity } from "@/lib/reservations/confirmation-schemas";

// The typed quantity, or null until it is a whole number the basket accepts.
function validQuantity(value: string, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= max
    ? parsed
    : null;
}

// What the field shows once it is left: an empty or out-of-range number is
// brought back into the range instead of being refused.
function clampQuantity(value: string, max: number) {
  const parsed = Math.round(Number(value));
  const next = Number.isFinite(parsed) ? parsed : 1;
  return String(Math.min(max, Math.max(1, next)));
}

// Choosing a size and adding it to the phone's basket. The basket holds no
// stock: only a confirmation takes it (docs/DECISIONS.md, 005). A sold out size
// cannot be chosen, so it cannot be added either.
export function CostumeOrder({
  userId,
  costumeModelName,
  variants,
}: {
  userId: string;
  costumeModelName: string;
  variants: CatalogueVariant[];
}) {
  const hydrated = useHydrated();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The field keeps what is typed, as text: clearing it must stay empty while
  // the coach types the next digit, so no clamp can turn « 5 » into « 15 ».
  const [quantity, setQuantity] = useState("1");
  const selected = variants.find(({ id }) => id === selectedId) ?? null;
  // The basket may hold more than the stock shows: the confirmation books what
  // is left and says so per line (docs/DECISIONS.md, 008). Only a sold out size
  // cannot be chosen at all.
  const maxQuantity = largestQuantity;
  const quantityNumber = validQuantity(quantity, maxQuantity);

  function choose(variant: CatalogueVariant) {
    if (variant.availableQty === 0) {
      return;
    }
    setSelectedId(variant.id);
    setQuantity("1");
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) {
      return;
    }
    if (quantityNumber === null) {
      toast.add({ title: "Saisissez une quantité.", type: "error" });
      return;
    }
    const parsed = basketLineSchema.safeParse({
      variantId: selected.id,
      costumeModelName,
      label: selected.label,
      quantity: quantityNumber,
    });
    if (!parsed.success) {
      toast.add({
        title: parsed.error.issues[0]?.message ?? "Saisissez une quantité.",
        type: "error",
      });
      return;
    }

    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      // Blocked storage: the basket cannot survive the page.
    }
    if (!storage) {
      toast.add({
        title:
          "Le panier ne peut pas être enregistré sur cet appareil. Autorisez le stockage local.",
        type: "error",
      });
      return;
    }

    const basket = readBasket(storage, userId);
    const updated = addBasketLine(basket, parsed.data);
    if (updated === basket) {
      toast.add({ title: basketFullMessage, type: "error" });
      return;
    }
    writeBasket(storage, userId, updated);
    toast.add({
      title: `Ajouté au panier : ${selected.label} × ${quantityNumber}.`,
      type: "success",
    });
    setQuantity("1");
  }

  const selectedLabel = selected?.label ?? null;

  return (
    <form onSubmit={add} method="post" noValidate className="grid gap-5">
      <section aria-labelledby="costume-sizes" className="grid gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <h2
            id="costume-sizes"
            className="font-heading text-[15px] font-semibold text-primary"
          >
            Taille
          </h2>
          <span className="text-xs text-muted-foreground">Restant / total</span>
        </div>
        {variants.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune taille disponible pour l’instant.
          </p>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {variants.map((variant) => {
              const soldOut = variant.availableQty === 0;
              const current = variant.id === selectedId;
              return (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => choose(variant)}
                  disabled={!hydrated || soldOut}
                  aria-pressed={current}
                  aria-label={`Taille ${variant.label}`}
                  data-sold-out={soldOut ? "true" : undefined}
                  className={cn(
                    "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 text-primary outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                    current
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted",
                    soldOut &&
                      "cursor-not-allowed border-dashed border-input bg-muted text-muted-foreground hover:bg-muted",
                  )}
                >
                  <span className="text-[15px] font-semibold">
                    {variant.label}
                  </span>
                  {soldOut ? (
                    <span className="rounded-full border border-status-danger-border bg-status-danger px-1.5 text-[10px] font-semibold text-status-danger-foreground">
                      Épuisé
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium">
                      {variant.availableQty}/{variant.totalQty}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {selected ? (
          <p className="text-xs text-muted-foreground" aria-live="polite">
            <StatusBadge
              tone={stockTone(selected.availableQty)}
              className="mr-1.5 px-2 py-0.5 text-[11px]"
            >
              {selected.availableQty} disponible
              {selected.availableQty > 1 ? "s" : ""}
            </StatusBadge>
            en {selected.label}
          </p>
        ) : null}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1">
          <button
            type="button"
            aria-label="Retirer un"
            onClick={() =>
              setQuantity(String(Math.max(1, (quantityNumber ?? 1) - 1)))
            }
            disabled={
              !hydrated ||
              !selected ||
              quantityNumber === null ||
              quantityNumber <= 1
            }
            className="flex size-11 items-center justify-center rounded-lg bg-muted text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40"
          >
            <MinusIcon aria-hidden="true" className="size-5" />
          </button>
          <label htmlFor="costume-quantity" className="sr-only">
            Quantité
          </label>
          <input
            id="costume-quantity"
            aria-label="Quantité"
            type="number"
            inputMode="numeric"
            min={1}
            max={maxQuantity}
            value={quantity}
            onChange={(event) => setQuantity(event.currentTarget.value)}
            // A clamp on every keystroke would make « 5 » untypable after a
            // cleared field: it waits for the field to be left.
            onBlur={() => setQuantity(clampQuantity(quantity, maxQuantity))}
            disabled={!hydrated || !selected}
            className="h-11 w-12 rounded-lg border-0 bg-transparent text-center text-[17px] font-semibold text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
          />
          <button
            type="button"
            aria-label="Ajouter un"
            onClick={() =>
              setQuantity(
                String(Math.min(maxQuantity, (quantityNumber ?? 0) + 1)),
              )
            }
            disabled={
              !hydrated ||
              !selected ||
              quantityNumber === null ||
              quantityNumber >= maxQuantity
            }
            className="flex size-11 items-center justify-center rounded-lg bg-muted text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40"
          >
            <PlusIcon aria-hidden="true" className="size-5" />
          </button>
        </div>
        <Button
          type="submit"
          disabled={!hydrated || !selected || quantityNumber === null}
          className="hidden h-[54px] flex-1 text-[15px] font-semibold lg:inline-flex"
        >
          Ajouter au panier
        </Button>
      </div>

      <Hint>{basketHoldsNoStockMessage}</Hint>

      {/* The phone's one action, fixed above the thumb. The tab bar is hidden on
          this focused screen, so the bar sits at the bottom safe area
          (docs/DECISIONS.md, 055). */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <div className="flex items-center gap-3">
          <div className="grid min-w-0 flex-1">
            <span className="text-xs text-muted-foreground">
              Taille {selectedLabel ?? "—"}
            </span>
            <span className="truncate text-sm font-semibold">
              {selectedLabel === null
                ? "Choisissez une taille"
                : quantityNumber === null
                  ? "Saisissez une quantité"
                  : `${quantityNumber} costume${quantityNumber > 1 ? "s" : ""}`}
            </span>
          </div>
          <Button
            type="submit"
            disabled={!hydrated || !selected || quantityNumber === null}
            className="h-13 min-w-40 flex-1 text-[15px] font-semibold"
          >
            Ajouter au panier
          </Button>
        </div>
      </div>
    </form>
  );
}
