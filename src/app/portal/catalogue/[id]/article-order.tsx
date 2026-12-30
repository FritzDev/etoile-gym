"use client";

import { cn } from "cn";
import { MinusIcon, PlusIcon } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { Hint } from "@/components/hint";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import {
  addableQuantity,
  addBasketLine,
  BASKET_CHANGED_EVENT,
  type Basket,
  basketLineQuantity,
  basketLineSchema,
  basketStorageKey,
  emptyBasket,
  readBasket,
  writeBasket,
} from "@/lib/basket/basket";
import {
  basketFullMessage,
  basketHoldsNoStockMessage,
} from "@/lib/basket/messages";
import type { CatalogueVariant } from "@/lib/catalogue/catalogue-browse";
import type { ColourRef } from "@/lib/catalogue/colors";
import { labelWithSizeWord } from "@/lib/catalogue/sizes";
import { stockTone } from "@/lib/catalogue/stock-tone";
import {
  asksForSize,
  type ColourChoice,
  colourChoices,
  initialColourId,
  missingChoice,
  variantAfterColour,
  variantsOfColour,
} from "./colour-choice";

// The typed quantity, or null until it is a whole number the basket accepts.
function validQuantity(value: string, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= max
    ? parsed
    : null;
}

// A whole number the field holds, even one above what may be added: the coach
// typed it, so the screen lowers it and says why instead of calling it empty.
function typedQuantity(value: string) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
}

// What the field shows once it is left: an empty or out-of-range number is
// brought back into the range instead of being refused.
function clampQuantity(value: string, max: number) {
  if (max < 1) {
    return "1";
  }
  const parsed = Math.round(Number(value));
  const next = Number.isFinite(parsed) ? parsed : 1;
  return String(Math.min(max, Math.max(1, next)));
}

// Why adding stops when the basket already holds every available piece of the
// chosen size (or size and colour), and what the coach may still add when it
// holds some.
function nothingMoreMessage(byColour: boolean) {
  return byColour
    ? "Tout le stock disponible de ce choix est déjà dans le panier."
    : "Tout le stock disponible de cette taille est déjà dans le panier.";
}

// Why a typed quantity above what may still be added was lowered: what is left
// to add and, when it counts, what the basket already holds.
function cappedQuantityMessage(max: number, held: number) {
  return held > 0
    ? `Quantité ramenée à ${max} : le panier en contient déjà ${held}.`
    : `Quantité ramenée à ${max} : il n’en reste que ${max}.`;
}

// The prompt when several sizes exist and none has been chosen yet.
export const chooseSizeMessage = "Choisissez une taille.";

// The prompt when an article counts by colour and no colour has been chosen yet.
export const chooseColourMessage = "Choisissez une couleur.";

// An article with one size in stock is ready to add: preselect it so the coach
// does not have to tap a size that is already the only choice.
export function initialSelectedVariantId(
  variants: readonly CatalogueVariant[],
): string | null {
  const only = variants.length === 1 ? variants[0] : undefined;
  return only !== undefined && only.availableQty > 0 ? only.id : null;
}

// Several sizes can be chosen and none is chosen yet: a tap on a quantity or
// add control explains that a size is missing instead of staying silently
// disabled. Sold out sizes cannot be chosen, so an all-sold-out article has
// nothing to ask for and keeps its controls disabled.
export function needsSizeChoice(
  variants: readonly CatalogueVariant[],
  selectedId: string | null,
) {
  return (
    variants.length > 1 &&
    variants.some(({ availableQty }) => availableQty > 0) &&
    selectedId === null
  );
}

// Reading window.localStorage itself can throw when storage is blocked.
function phoneStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// Choosing a size, or a colour then a size when the article counts its stock per
// colour (docs/DECISIONS.md, 081), and adding it to the phone's basket. The
// basket holds no stock: only a confirmation takes it (docs/DECISIONS.md, 005).
// A sold out choice cannot be chosen, so it cannot be added either.
export function ArticleOrder({
  userId,
  articleModelName,
  variants,
  stockByColour = false,
  colours = [],
}: {
  userId: string;
  articleModelName: string;
  variants: CatalogueVariant[];
  stockByColour?: boolean;
  colours?: ColourRef[];
}) {
  const hydrated = useHydrated();
  const choices = stockByColour ? colourChoices(variants, colours) : [];
  const [colourId, setColourId] = useState<string | null>(() =>
    stockByColour ? initialColourId(choices) : null,
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    () =>
      initialSelectedVariantId(variants) ??
      (colourId === null ? null : variantAfterColour(variants, colourId, null)),
  );
  // The field keeps what is typed, as text: clearing it must stay empty while
  // the coach types the next digit, so no clamp can turn « 5 » into « 15 ».
  const [quantity, setQuantity] = useState("1");
  const [promptRequested, setPromptRequested] = useState(false);
  const sizesSection = useRef<HTMLElement>(null);
  const coloursSection = useRef<HTMLElement>(null);
  // The phone's basket, so the cap counts what it already holds for the size.
  // It is not known while the server renders, and is read once the browser can
  // store it (docs/DECISIONS.md, 005).
  const [basket, setBasket] = useState<Basket>(emptyBasket);
  const selected = variants.find(({ id }) => id === selectedId) ?? null;

  useEffect(() => {
    function refresh() {
      const storage = phoneStorage();
      if (storage) {
        setBasket(readBasket(storage, userId));
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === basketStorageKey(userId)) {
        refresh();
      }
    }
    refresh();
    window.addEventListener(BASKET_CHANGED_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(BASKET_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, [userId]);

  // What is left to add: the size's stock minus what the basket already holds.
  // A size whose stock dropped below the basket's line offers nothing more, and
  // the basket keeps the quantity it has rather than rewriting it.
  const heldQuantity = selected ? basketLineQuantity(basket, selected.id) : 0;
  const maxQuantity = selected
    ? addableQuantity(basket, selected.id, selected.availableQty)
    : 0;
  const quantityNumber = validQuantity(quantity, maxQuantity);
  const typedNumber = typedQuantity(quantity);
  const selectedSoldOut = selected !== null && selected.availableQty === 0;
  const missing = stockByColour
    ? missingChoice({ variants, stockByColour, colourId, selectedId })
    : needsSizeChoice(variants, selected?.id ?? null)
      ? "size"
      : null;
  const askForChoice = missing !== null;
  const showSizePrompt = missing === "size" && promptRequested;
  const showColourPrompt = missing === "colour" && promptRequested;
  const showSizes = !stockByColour || asksForSize(variants);
  // The sizes of the chosen colour; none are offered before a colour is chosen.
  const sizeVariants = stockByColour
    ? colourId === null
      ? []
      : variantsOfColour(variants, colourId)
    : variants;
  const choiceWord = !stockByColour
    ? "Taille"
    : showSizes
      ? "Choix"
      : "Couleur";
  // Typed above the cap: the field still says what was typed, and the screen
  // explains the cap instead of asking for a quantity.
  const overCap =
    typedNumber !== null && maxQuantity >= 1 && typedNumber > maxQuantity;

  function promptForChoice() {
    setPromptRequested(true);
    const colourFirst = missing === "colour";
    // One id: repeated taps replace the message instead of stacking identical
    // alerts on top of the inline prompt.
    toast.add({
      id: colourFirst ? "article-colour-required" : "article-size-required",
      title: colourFirst ? chooseColourMessage : chooseSizeMessage,
      type: "error",
    });
    const section = colourFirst ? coloursSection.current : sizesSection.current;
    if (!section || typeof window === "undefined") {
      return;
    }
    // Only a phone scrolls: the size buttons can sit above the quantity and
    // add controls once the coach has scrolled down.
    if (window.matchMedia("(min-width: 1024px)").matches) {
      return;
    }
    const box = section.getBoundingClientRect();
    if (box.top >= 0 && box.bottom <= window.innerHeight) {
      return;
    }
    section.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "center",
    });
  }

  function choose(variant: CatalogueVariant) {
    if (variant.availableQty === 0) {
      return;
    }
    setSelectedId(variant.id);
    setQuantity("1");
    setPromptRequested(false);
  }

  function chooseColour(choice: ColourChoice) {
    if (choice.availableQty === 0) {
      return;
    }
    setColourId(choice.id);
    setSelectedId(
      variantAfterColour(variants, choice.id, selected?.sizeValue ?? null),
    );
    setQuantity("1");
    setPromptRequested(false);
  }

  function removeOne() {
    if (!selected) {
      if (askForChoice) {
        promptForChoice();
      }
      return;
    }
    setQuantity(String(Math.max(1, (quantityNumber ?? 1) - 1)));
  }

  function addOne() {
    if (!selected) {
      if (askForChoice) {
        promptForChoice();
      }
      return;
    }
    setQuantity(String(Math.min(maxQuantity, (quantityNumber ?? 0) + 1)));
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) {
      if (askForChoice) {
        promptForChoice();
      }
      return;
    }
    if (typedNumber === null) {
      toast.add({ title: "Saisissez une quantité.", type: "error" });
      return;
    }
    const storage = phoneStorage();
    if (!storage) {
      toast.add({
        title:
          "Le panier ne peut pas être enregistré sur cet appareil. Autorisez le stockage local.",
        type: "error",
      });
      return;
    }

    // The cap is counted again from storage: another tab may have changed the
    // basket since it was read, and adding several times must not go over.
    const stored = readBasket(storage, userId);
    setBasket(stored);
    const remaining = addableQuantity(
      stored,
      selected.id,
      selected.availableQty,
    );
    if (remaining < 1) {
      setQuantity("1");
      toast.add({ title: nothingMoreMessage(stockByColour), type: "error" });
      return;
    }
    const requested = Math.min(typedNumber, remaining);
    if (requested < typedNumber) {
      setQuantity(String(requested));
      toast.add({
        title: cappedQuantityMessage(
          requested,
          basketLineQuantity(stored, selected.id),
        ),
        type: "warning",
      });
    }

    const parsed = basketLineSchema.safeParse({
      variantId: selected.id,
      articleModelName,
      label: selected.label,
      quantity: requested,
    });
    if (!parsed.success) {
      toast.add({
        title: parsed.error.issues[0]?.message ?? "Saisissez une quantité.",
        type: "error",
      });
      return;
    }

    const updated = addBasketLine(stored, parsed.data);
    if (updated === stored) {
      toast.add({ title: basketFullMessage, type: "error" });
      return;
    }
    writeBasket(storage, userId, updated);
    setBasket(updated);
    toast.add({
      title: `Ajouté au panier : ${selected.label} × ${requested}.`,
      type: "success",
    });
    setQuantity("1");
  }

  const selectedLabel = selected?.label ?? null;

  // What the chosen variant has left, and why it cannot be added when it cannot.
  const status = (
    <>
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
          {heldQuantity > 0 ? ` · ${heldQuantity} dans le panier` : ""}
        </p>
      ) : null}
      {selected && selectedSoldOut ? (
        <p className="text-sm text-status-danger-foreground" role="status">
          {stockByColour
            ? "Ce choix n’est plus disponible."
            : "Cette taille n’est plus disponible."}
        </p>
      ) : selected && maxQuantity === 0 && heldQuantity > 0 ? (
        <p className="text-sm text-status-danger-foreground" role="status">
          {nothingMoreMessage(stockByColour)}
        </p>
      ) : null}
    </>
  );

  return (
    <form onSubmit={add} method="post" noValidate className="grid gap-5">
      {stockByColour ? (
        <section
          ref={coloursSection}
          aria-labelledby="article-colours"
          className="grid gap-2.5"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2
              id="article-colours"
              className="font-heading text-[15px] font-semibold text-primary"
            >
              Couleur
            </h2>
            <span className="text-xs text-muted-foreground">
              Restant / total
            </span>
          </div>
          {choices.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune couleur disponible pour l’instant.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {choices.map((choice) => {
                const soldOut = choice.availableQty === 0;
                const current = choice.id === colourId;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => chooseColour(choice)}
                    disabled={!hydrated || soldOut}
                    aria-pressed={current}
                    aria-label={`Couleur ${choice.name}`}
                    aria-invalid={
                      showColourPrompt && !soldOut ? true : undefined
                    }
                    aria-describedby={
                      showColourPrompt && !soldOut
                        ? "article-colours-error"
                        : undefined
                    }
                    data-sold-out={soldOut ? "true" : undefined}
                    className={cn(
                      "flex min-h-14 items-center gap-2 rounded-xl border px-3 text-left text-primary outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                      current
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background hover:bg-muted",
                      soldOut &&
                        "cursor-not-allowed border-dashed border-input bg-muted text-muted-foreground hover:bg-muted",
                      showColourPrompt &&
                        !soldOut &&
                        "border-destructive ring-2 ring-destructive",
                    )}
                  >
                    <ColourSwatch
                      hex={choice.hex}
                      className="size-5 shrink-0"
                    />
                    <span className="grid min-w-0 gap-0.5">
                      <span className="truncate text-[15px] font-semibold">
                        {choice.name}
                      </span>
                      {soldOut ? (
                        <span className="w-fit rounded-full border border-status-danger-border bg-status-danger px-1.5 text-[10px] font-semibold text-status-danger-foreground">
                          Épuisé
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium">
                          {choice.availableQty}/{choice.totalQty}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {showColourPrompt ? (
            <p
              id="article-colours-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {chooseColourMessage}
            </p>
          ) : null}
        </section>
      ) : null}

      {showSizes ? (
        <section
          ref={sizesSection}
          aria-labelledby="article-sizes"
          className="grid gap-2.5"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2
              id="article-sizes"
              className="font-heading text-[15px] font-semibold text-primary"
            >
              Taille
            </h2>
            <span className="text-xs text-muted-foreground">
              Restant / total
            </span>
          </div>
          {variants.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune taille disponible pour l’instant.
            </p>
          ) : stockByColour && colourId === null ? (
            <p className="text-sm text-muted-foreground">
              Choisissez d’abord une couleur pour voir ses tailles.
            </p>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {sizeVariants.map((variant) => {
                const soldOut = variant.availableQty === 0;
                const current = variant.id === selectedId;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => choose(variant)}
                    disabled={!hydrated || soldOut}
                    aria-pressed={current}
                    aria-label={labelWithSizeWord(variant.sizeLabel)}
                    aria-invalid={showSizePrompt && !soldOut ? true : undefined}
                    aria-describedby={
                      showSizePrompt && !soldOut
                        ? "article-sizes-error"
                        : undefined
                    }
                    data-sold-out={soldOut ? "true" : undefined}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 text-primary outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                      current
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background hover:bg-muted",
                      soldOut &&
                        "cursor-not-allowed border-dashed border-input bg-muted text-muted-foreground hover:bg-muted",
                      showSizePrompt &&
                        !soldOut &&
                        "border-destructive ring-2 ring-destructive",
                    )}
                  >
                    <span className="text-[15px] font-semibold">
                      {variant.sizeLabel}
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
          {showSizePrompt ? (
            <p
              id="article-sizes-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {chooseSizeMessage}
            </p>
          ) : null}
          {status}
        </section>
      ) : null}

      {showSizes ? null : <div className="grid gap-2.5">{status}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1">
          <button
            type="button"
            aria-label="Retirer un"
            onClick={removeOne}
            disabled={
              !hydrated ||
              (!askForChoice &&
                (!selected || quantityNumber === null || quantityNumber <= 1))
            }
            className="flex size-11 items-center justify-center rounded-lg bg-muted text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40"
          >
            <MinusIcon aria-hidden="true" className="size-5" />
          </button>
          <label htmlFor="article-quantity" className="sr-only">
            Quantité
          </label>
          <input
            id="article-quantity"
            aria-label="Quantité"
            type="number"
            inputMode="numeric"
            min={1}
            max={Math.max(maxQuantity, 1)}
            value={quantity}
            onChange={(event) => setQuantity(event.currentTarget.value)}
            // A clamp on every keystroke would make « 5 » untypable after a
            // cleared field: it waits for the field to be left, stops at what
            // the basket may still take for this size, and says why when it
            // lowers a number the coach typed.
            onBlur={() => {
              const typed = typedQuantity(quantity);
              setQuantity(clampQuantity(quantity, maxQuantity));
              if (typed !== null && maxQuantity >= 1 && typed > maxQuantity) {
                toast.add({
                  title: cappedQuantityMessage(maxQuantity, heldQuantity),
                  type: "warning",
                });
              }
            }}
            disabled={!hydrated || !selected || maxQuantity < 1}
            className="h-11 w-12 rounded-lg border-0 bg-transparent text-center text-[17px] font-semibold text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
          />
          <button
            type="button"
            aria-label="Ajouter un"
            onClick={addOne}
            disabled={
              !hydrated ||
              (!askForChoice &&
                (!selected ||
                  maxQuantity < 1 ||
                  quantityNumber === null ||
                  quantityNumber >= maxQuantity))
            }
            className="flex size-11 items-center justify-center rounded-lg bg-muted text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40"
          >
            <PlusIcon aria-hidden="true" className="size-5" />
          </button>
        </div>
        <Button
          type="submit"
          disabled={
            !hydrated ||
            (!askForChoice &&
              (!selected || maxQuantity < 1 || typedNumber === null))
          }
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
            <span className="truncate text-xs text-muted-foreground">
              {choiceWord} {selectedLabel ?? "—"}
            </span>
            <span className="truncate text-sm font-semibold">
              {selectedLabel === null
                ? missing === "colour"
                  ? "Choisissez une couleur"
                  : missing === "size"
                    ? "Choisissez une taille"
                    : "Épuisé"
                : selectedSoldOut
                  ? stockByColour
                    ? "Choix épuisé"
                    : "Taille épuisée"
                  : maxQuantity === 0
                    ? "Déjà au panier"
                    : overCap
                      ? `Maximum ${maxQuantity}`
                      : typedNumber === null
                        ? "Saisissez une quantité"
                        : `${typedNumber} article${typedNumber > 1 ? "s" : ""}`}
            </span>
          </div>
          <Button
            type="submit"
            disabled={
              !hydrated ||
              (!askForChoice &&
                (!selected || maxQuantity < 1 || typedNumber === null))
            }
            className="h-13 min-w-40 flex-1 text-[15px] font-semibold"
          >
            Ajouter au panier
          </Button>
        </div>
      </div>
    </form>
  );
}
