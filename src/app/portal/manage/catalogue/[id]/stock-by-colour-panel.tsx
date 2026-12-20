"use client";

import { cn } from "cn";
import { type FormEvent, useId, useState } from "react";
import { ColourSwatch } from "@/components/colour-swatch";
import { FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import { stockByColourSchema } from "@/lib/catalogue/catalogue-schemas";
import type { ColourRef } from "@/lib/catalogue/colors";
import {
  notEnoughAvailableMessage,
  refusalMessage,
  stockByColourOffMessage,
  stockByColourOnMessage,
  stockOutMessage,
} from "@/lib/catalogue/messages";
import type { StockSize } from "@/lib/catalogue/stock-by-colour";
import { changeStockByColour } from "../actions";
import { runAction } from "../run-action";

const lineKey = (size: StockSize, colourId: string | null) =>
  `${size.sizeType}|${size.sizeValue}|${colourId ?? ""}`;

// The refusals after which the action refreshed the screen.
const refreshingRefusals: ReadonlySet<string> = new Set([
  "already-set",
  "sizes-changed",
  "no-colour",
  "model-archived",
  "not-found",
  "colour-not-of-article",
  "color-unavailable",
]);

// The « Stock par couleur » switch of an article (docs/DECISIONS.md, 080).
// Changing it asks the quantity of every size, per colour when it turns on, and
// is refused while anything is reserved or checked out. The switch shows what
// is saved; a change waits for its confirmation below it.
export function StockByColourPanel({
  articleModelId,
  stockByColour,
  archived,
  colours,
  sizes,
}: {
  articleModelId: string;
  stockByColour: boolean;
  archived: boolean;
  // The article's active colours: the ones a count can be started in.
  colours: readonly ColourRef[];
  // The sizes of the active variants, colours merged.
  sizes: readonly StockSize[];
}) {
  const hydrated = useHydrated();
  const id = useId();
  const [converting, setConverting] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [quantities, setQuantities] = useState<Record<string, string>>({});

  useLeaveScreen(() => {
    setConverting(false);
    setError(undefined);
  });

  const outQty = sizes.reduce((sum, { outQty: out }) => sum + out, 0);
  const turningOn = !stockByColour;
  // The colour columns of the form: the active colours to start counting in,
  // none to stop.
  const columns: readonly (ColourRef | null)[] = turningOn ? colours : [null];
  const checked = stockByColour !== converting;
  const blocked =
    archived ||
    outQty > 0 ||
    (turningOn && colours.length === 0 && !converting);

  function start() {
    // What each size holds is shown as a reference; the quantities start at 0
    // per colour, to be counted. Turning off starts at what the sizes hold.
    setQuantities(
      Object.fromEntries(
        sizes.flatMap((size) =>
          columns.map((colour) => [
            lineKey(size, colour?.id ?? null),
            turningOn ? "0" : String(size.totalQty),
          ]),
        ),
      ),
    );
    setError(undefined);
    setConverting(true);
  }

  function cancel() {
    setConverting(false);
    setError(undefined);
  }

  function fail(message: string) {
    setPending(false);
    setError(message);
    toast.add({ title: message, type: "error" });
  }

  // The action refreshed the screen: the article is not what the form was drawn
  // from (the switch, the sizes or the stock changed), so the form is closed
  // rather than kept with quantities that no longer fit.
  function refuse(message: string) {
    setPending(false);
    setConverting(false);
    setQuantities({});
    setError(undefined);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = stockByColourSchema.safeParse({
      articleModelId,
      enabled: turningOn,
      lines: sizes.flatMap((size) =>
        columns.map((colour) => ({
          sizeType: size.sizeType,
          sizeValue: size.sizeValue,
          colourId: colour?.id ?? null,
          totalQty: quantities[lineKey(size, colour?.id ?? null)] ?? "",
        })),
      ),
    });
    if (!parsed.success) {
      fail(parsed.error.issues[0]?.message ?? refusalMessage("invalid"));
      return;
    }

    setPending(true);
    setError(undefined);
    await runAction(
      () => changeStockByColour(parsed.data),
      (result) => {
        if (result.status === "converted") {
          setPending(false);
          setConverting(false);
          toast.add({
            title: result.stockByColour
              ? stockByColourOnMessage
              : stockByColourOffMessage,
            type: "success",
          });
        } else if (result.status === "stock-out") {
          refuse(stockOutMessage(result.outQty));
        } else if (result.status === "not-enough-available") {
          refuse(notEnoughAvailableMessage(result.outQty));
        } else if (refreshingRefusals.has(result.status)) {
          refuse(refusalMessage(result.status));
        } else {
          fail(refusalMessage(result.status));
        }
      },
      fail,
    );
  }

  return (
    <div
      className="grid gap-3 rounded-2xl border border-border bg-card p-4"
      data-slot="stock-by-colour"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-1">
          <p id={`${id}title`} className="font-medium">
            Stock par couleur
          </p>
          <p id={`${id}help`} className="text-sm text-muted-foreground">
            {stockByColour
              ? "Chaque taille est comptée dans chaque couleur."
              : "Chaque taille est comptée une seule fois, quelle que soit sa couleur."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={`${id}title`}
          aria-describedby={`${id}help`}
          disabled={!hydrated || pending || blocked}
          onClick={converting ? cancel : start}
          className={cn(
            "relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border border-border transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
            checked ? "bg-primary" : "bg-secondary",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "inline-block size-5 rounded-full bg-card shadow-sm transition-transform",
              checked ? "translate-x-6" : "translate-x-1",
            )}
          />
        </button>
      </div>

      {archived ? (
        <Hint tone="warning">
          Restaurez l’article pour changer son mode de stock.
        </Hint>
      ) : outQty > 0 ? (
        <Hint tone="warning">{stockOutMessage(outQty)}</Hint>
      ) : turningOn && colours.length === 0 ? (
        <Hint>{refusalMessage("no-colour")}</Hint>
      ) : null}

      {converting ? (
        <form
          method="post"
          noValidate
          onSubmit={submit}
          className="grid gap-4"
          aria-label={
            turningOn
              ? "Compter le stock par couleur"
              : "Compter le stock sans couleur"
          }
        >
          <Hint>
            {turningOn
              ? "Saisissez la quantité de chaque taille dans chaque couleur. Les tailles actuelles sont archivées : les réservations passées les gardent."
              : "Saisissez la quantité de chaque taille, toutes couleurs ensemble. Les tailles par couleur sont archivées : les réservations passées les gardent."}
          </Hint>
          <FormError message={error} />
          {sizes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune taille à convertir : ajoutez-les ensuite avec leur couleur.
            </p>
          ) : (
            <ul className="grid gap-3">
              {sizes.map((size) => (
                <li
                  key={`${size.sizeType}|${size.sizeValue}`}
                  className="grid gap-2 rounded-xl border border-border p-3"
                >
                  <p className="font-medium break-words">
                    {size.label}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      Stock actuel : {size.totalQty}
                    </span>
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {columns.map((colour) => {
                      const key = lineKey(size, colour?.id ?? null);
                      const inputId = `${id}${key}`;
                      return (
                        <label
                          key={key}
                          htmlFor={inputId}
                          className="flex min-h-11 items-center gap-2 text-sm"
                        >
                          {colour ? <ColourSwatch hex={colour.hex} /> : null}
                          <span className="min-w-0 flex-1 break-words">
                            {colour ? colour.name : "Toutes couleurs"}
                          </span>
                          <Input
                            id={inputId}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={quantities[key] ?? ""}
                            onChange={(event) => {
                              const { value } = event.currentTarget;
                              setQuantities((current) => ({
                                ...current,
                                [key]: value,
                              }));
                            }}
                            aria-label={`${size.label}${colour ? `, ${colour.name}` : ""} : quantité`}
                            className="h-11 w-24"
                          />
                        </label>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="submit"
              className="h-11"
              disabled={!hydrated || pending}
            >
              {pending
                ? "Conversion…"
                : turningOn
                  ? "Compter par couleur"
                  : "Ne plus compter par couleur"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={cancel}
            >
              Annuler
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
