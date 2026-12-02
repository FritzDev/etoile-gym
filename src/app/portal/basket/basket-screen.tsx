"use client";

import { cn } from "cn";
import { usePathname } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { FieldError, FormError } from "@/components/form-message";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useLeaveScreen } from "@/components/use-leave-screen";
import type { Role } from "@/generated/prisma/enums";
import {
  applyConfirmationToStoredBasket,
  type Basket,
  type BasketLine,
  basketWithSubmissionId,
  readBasket,
  reconcileBasketTeam,
  removeBasketLine,
  setBasketQuantity,
  setBasketTeamId,
  writeBasket,
} from "@/lib/basket/basket";
import type { BasketAvailabilityLine } from "@/lib/basket/basket-availability";
import {
  basketAdminNoTeamMessage,
  basketAvailabilityFailedMessage,
  basketEmptyMessage,
  basketHoldsNoStockMessage,
  basketLostAnswerMessage,
  basketNoTeamMessage,
  basketTeamChangedMessage,
} from "@/lib/basket/messages";
import type { BookingWindowStatus } from "@/lib/booking/booking-window";
import { bookingWindowStatusMessage } from "@/lib/booking/messages";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import {
  type ConfirmBasketErrors,
  confirmBasketFieldErrors,
  confirmBasketSchema,
  type LineOutcome,
} from "@/lib/reservations/confirmation-schemas";
import {
  type ConfirmBasketResult,
  confirmBasket,
  readBasketAvailability,
} from "./actions";

type Errors = ConfirmBasketErrors & { form?: string };

type Availability = {
  status: "loading" | "ready" | "failed";
  byId: Record<string, BasketAvailabilityLine>;
};

type ResultLine = {
  outcome: LineOutcome;
  costumeModelName: string;
  label: string;
};

type ResultView = {
  status: "booked" | "already-booked" | "nothing-booked";
  lines: ResultLine[];
};

// Reading window.localStorage itself can throw when storage is blocked: the
// basket then only lasts for this page.
function phoneStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// The basket screen: the lines live on this phone, the stock is read from the
// server on every load. Nothing here changes stock before the confirmation,
// and the confirmation waits for the server (docs/DECISIONS.md, 008).
export function BasketScreen({
  userId,
  role,
  windowStatus,
  teams,
}: {
  userId: string;
  role: Role;
  windowStatus: BookingWindowStatus;
  // The coach's own active teams, the only teams the basket may offer.
  teams: { id: string; name: string }[];
}) {
  const pathname = usePathname();
  const previousPathname = useRef(pathname);
  const id = useId();
  const [basket, setBasket] = useState<Basket>({
    lines: [],
    teamId: null,
    submissionId: null,
  });
  const [loaded, setLoaded] = useState(false);
  // Set when the stored team can no longer be used: the lines stay, the coach
  // picks another team before confirming.
  const [teamNotice, setTeamNotice] = useState<string>();
  const [availability, setAvailability] = useState<Availability>({
    status: "loading",
    byId: {},
  });
  const [bookingWindow, setBookingWindow] = useState(windowStatus);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ResultView | null>(null);
  // Bumped when the stock must be read again while the line ids stay the same:
  // coming back to the screen, or after a confirmation left lines short.
  const [stockRevision, setStockRevision] = useState(0);
  // A synchronous guard: two taps in the same tick would both pass a state
  // check, and a second request must never be sent.
  const sending = useRef(false);
  // The revision whose stock was last read, and the ids that read covered, so
  // removing a line does not read every remaining line again.
  const lastStockRevision = useRef<number | null>(null);
  const readVariantIds = useRef<Set<string>>(new Set());

  useLeaveScreen(() => {
    setErrors({});
    setResult(null);
  });

  // The teams as one stable key: the server may send a new array for the same
  // teams, and re-reading the basket each time would be pointless.
  const availableTeamIds = teams.map((team) => team.id);
  const teamIdsKey = availableTeamIds.join(",");

  // Read this account's basket once, when the browser can store it. The
  // server's HTML cannot know it: the basket is not in the database.
  // The teams are reconciled by the effect below, never by re-reading storage:
  // a change made just before, not yet written, must not be replaced by the
  // stored copy.
  useEffect(() => {
    const storage = phoneStorage();
    if (storage) {
      setBasket(readBasket(storage, userId));
    }
    setLoaded(true);
  }, [userId]);

  // The latest basket, so the team reconciliation below never works from a
  // snapshot taken before an edit.
  const currentBasket = useRef(basket);
  useEffect(() => {
    currentBasket.current = basket;
  }, [basket]);

  // An admin changed this coach's teams after the page was loaded: only the
  // chosen team is reconciled, the lines stay as they are in memory.
  useEffect(() => {
    if (!loaded) {
      return;
    }
    const ids = teamIdsKey === "" ? [] : teamIdsKey.split(",");
    const { basket: next, cleared } = reconcileBasketTeam(
      currentBasket.current,
      ids,
    );
    if (next !== currentBasket.current) {
      setBasket(next);
    }
    if (cleared) {
      setTeamNotice(basketTeamChangedMessage);
    }
  }, [loaded, teamIdsKey]);

  // Next.js keeps the catalogue page hidden. Coming back here must show what
  // was added since the basket was last read.
  useEffect(() => {
    const storage = phoneStorage();
    if (
      storage &&
      loaded &&
      pathname === "/portal/basket" &&
      previousPathname.current !== pathname
    ) {
      setBasket(readBasket(storage, userId));
      setStockRevision((revision) => revision + 1);
    }
    previousPathname.current = pathname;
  }, [pathname, loaded, userId]);

  useEffect(() => {
    const storage = phoneStorage();
    if (loaded && storage) {
      writeBasket(storage, userId, basket);
    }
  }, [basket, loaded, userId]);

  // One stable key: the ids, not the quantities or the order of the lines,
  // plus a revision that forces a read when the ids stay the same.
  const variantKey = basket.lines
    .map((line) => line.variantId)
    .sort()
    .join(",");
  const availabilityKey = `${stockRevision}:${variantKey}`;

  useEffect(() => {
    if (!loaded) {
      return;
    }
    const ids = availabilityKey.slice(availabilityKey.indexOf(":") + 1);
    const variantIds = ids === "" ? [] : ids.split(",");
    if (variantIds.length === 0) {
      lastStockRevision.current = stockRevision;
      readVariantIds.current = new Set();
      setAvailability({ status: "ready", byId: {} });
      return;
    }

    // A revision change means the stock changed: the values from before it are
    // stale, so they are not kept while the new read runs or when it fails.
    const revisionChanged = lastStockRevision.current !== stockRevision;

    // Removing a line must not make the remaining ones look unknown: keep what
    // is already known for the ids still held, and forget only the removed id.
    setAvailability((current) => {
      const byId: Record<string, BasketAvailabilityLine> = {};
      if (!revisionChanged) {
        for (const variantId of variantIds) {
          const known = current.byId[variantId];
          if (known) {
            byId[variantId] = known;
          }
        }
      }
      return { status: "loading", byId };
    });

    // A removal changes the line set but not the stock: only a new id, or a
    // revision that says the stock changed, needs another read.
    const mustRead =
      revisionChanged ||
      variantIds.some((variantId) => !readVariantIds.current.has(variantId));
    if (!mustRead) {
      setAvailability((current) => ({ ...current, status: "ready" }));
      return;
    }

    let cancelled = false;
    void readBasketAvailability({ variantIds })
      .then((answer) => {
        if (cancelled) {
          return;
        }
        if (leaveWithoutAccess(answer.status)) {
          return;
        }
        if (answer.status === "available") {
          // Only a read that answered may be remembered as read: a cancelled
          // or failed one must be tried again by the next effect run.
          lastStockRevision.current = stockRevision;
          readVariantIds.current = new Set(variantIds);
          setAvailability({
            status: "ready",
            byId: Object.fromEntries(
              answer.lines.map((line) => [line.variantId, line]),
            ),
          });
        } else {
          setAvailability((current) => ({
            status: "failed",
            byId: revisionChanged ? {} : current.byId,
          }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailability((current) => ({
            status: "failed",
            byId: revisionChanged ? {} : current.byId,
          }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loaded, availabilityKey, stockRevision]);

  function changeTeam(teamId: string) {
    setBasket((current) =>
      setBasketTeamId(current, teamId === "" ? null : teamId),
    );
    setTeamNotice(undefined);
    setErrors((current) => ({ ...current, teamId: undefined }));
  }

  function changeQuantity(variantId: string, quantity: number) {
    setBasket((current) => setBasketQuantity(current, variantId, quantity));
    setResult(null);
  }

  function removeLine(variantId: string) {
    setBasket((current) => removeBasketLine(current, variantId));
    setResult(null);
  }

  function fail(found: Errors, message: string) {
    setErrors(found);
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !loaded) {
      return;
    }

    const lines = basket.lines.map(({ variantId, quantity }) => ({
      variantId,
      quantity,
    }));
    const submissionId = basket.submissionId ?? crypto.randomUUID();
    const parsed = confirmBasketSchema.safeParse({
      teamId: basket.teamId,
      submissionId,
      lines,
    });
    if (!parsed.success) {
      const found = confirmBasketFieldErrors(parsed.error);
      const message =
        found.teamId ??
        found.basket ??
        found.lines?.[0] ??
        "Vérifiez le panier.";
      fail(found, message);
      return;
    }

    // The id is stored before the request, so a lost answer can be retried
    // with the same one and cannot book twice (stock rule 5).
    const storage = phoneStorage();
    const next = basketWithSubmissionId(basket, parsed.data.submissionId);
    setBasket(next);
    if (storage) {
      writeBasket(storage, userId, next);
    }
    setErrors({});
    setResult(null);
    sending.current = true;
    setPending(true);

    let answer: ConfirmBasketResult;
    try {
      answer = await confirmBasket(parsed.data);
    } catch {
      sending.current = false;
      setPending(false);
      fail({ form: basketLostAnswerMessage }, basketLostAnswerMessage);
      return;
    }
    sending.current = false;
    setPending(false);
    if (answer.status === "signed-out" || answer.status === "forbidden") {
      leaveWithoutAccess(answer.status);
      return;
    }

    if (answer.status === "failed") {
      fail({ form: basketLostAnswerMessage }, basketLostAnswerMessage);
      return;
    }
    if (answer.status === "invalid") {
      const message = "La demande n’est pas valable. Rechargez la page.";
      fail({ form: message }, message);
      return;
    }
    if (answer.status === "invalid-fields") {
      const message =
        answer.errors.teamId ??
        answer.errors.basket ??
        answer.errors.lines?.[0] ??
        "Vérifiez le panier.";
      fail(answer.errors, message);
      return;
    }
    if (answer.status === "team-unavailable") {
      // Nothing was booked: the team left the coach's list or was deactivated.
      // The lines stay, and picking another team is all that is needed.
      const cleared = setBasketTeamId(next, null);
      setBasket(cleared);
      if (storage) {
        writeBasket(storage, userId, cleared);
      }
      setTeamNotice(basketTeamChangedMessage);
      fail({ teamId: basketTeamChangedMessage }, basketTeamChangedMessage);
      return;
    }
    if (answer.status === "window-closed") {
      // Nothing was booked: the same id may be evaluated again later.
      const cleared = basketWithSubmissionId(next, null);
      setBasket(cleared);
      if (storage) {
        writeBasket(storage, userId, cleared);
      }
      setBookingWindow(answer.window);
      const message = bookingWindowStatusMessage(answer.window);
      fail({ form: message }, message);
      return;
    }

    // What was booked, with the names the basket showed before the lines left.
    const byVariant = new Map(
      basket.lines.map((line) => [line.variantId, line]),
    );
    const resultLines = answer.lines.map((outcome): ResultLine => {
      const line = byVariant.get(outcome.variantId);
      const known = availability.byId[outcome.variantId];
      return {
        outcome,
        costumeModelName:
          line?.costumeModelName ?? known?.costumeModelName ?? "",
        label:
          "label" in outcome
            ? outcome.label
            : (line?.label ?? known?.label ?? ""),
      };
    });

    const updated = applyConfirmationToStoredBasket(
      next,
      storage,
      userId,
      answer.lines,
    );
    setBasket(updated);
    setResult({ status: answer.status, lines: resultLines });
    setStockRevision((revision) => revision + 1);

    if (answer.status === "booked") {
      toast.add({ title: "Réservation enregistrée.", type: "success" });
    } else if (answer.status === "already-booked") {
      toast.add({
        title: "Cette demande avait déjà été réservée.",
        type: "warning",
      });
    } else {
      toast.add({
        title: "Aucune ligne n’a été réservée.",
        type: "error",
      });
    }
  }

  const canConfirm =
    loaded &&
    !pending &&
    basket.lines.length > 0 &&
    basket.teamId !== null &&
    bookingWindow.state === "open";

  return (
    <div className="grid gap-3">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Panier
          </h1>
          <p className="text-sm text-muted-foreground">
            {basketHoldsNoStockMessage}
          </p>
        </CardHeader>
        <CardContent className="grid gap-1">
          <p className="text-sm">
            {basket.lines.length === 0
              ? basketEmptyMessage
              : `${pieceCount(
                  basket.lines.reduce(
                    (total, line) => total + line.quantity,
                    0,
                  ),
                )} dans ${basket.lines.length} taille${
                  basket.lines.length > 1 ? "s" : ""
                }.`}
          </p>
        </CardContent>
      </Card>

      {loaded && teams.length === 0 ? (
        <Card>
          <CardContent>
            <p role="status" className="text-destructive">
              {role === "ADMIN"
                ? basketAdminNoTeamMessage
                : basketNoTeamMessage}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {result ? <ConfirmationResult result={result} /> : null}

      {loaded && basket.lines.length > 0 ? (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold text-primary">
              Vos tailles
            </h2>
            {availability.status === "loading" ? (
              <p className="text-sm text-muted-foreground">Lecture du stock…</p>
            ) : null}
            {availability.status === "failed" ? (
              <p className="text-sm text-destructive">
                {basketAvailabilityFailedMessage}
              </p>
            ) : null}
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {basket.lines.map((line) => (
                <BasketLineRow
                  key={line.variantId}
                  line={line}
                  known={availability.byId[line.variantId]}
                  pending={pending}
                  onQuantity={(quantity) =>
                    changeQuantity(line.variantId, quantity)
                  }
                  onRemove={() => removeLine(line.variantId)}
                />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {loaded && basket.lines.length > 0 ? (
        <Card>
          <CardContent>
            <form
              method="post"
              noValidate
              onSubmit={submit}
              className="grid gap-4"
            >
              <div className="grid gap-2">
                <Label htmlFor={`${id}team`}>Équipe</Label>
                <select
                  id={`${id}team`}
                  name="teamId"
                  value={basket.teamId ?? ""}
                  onChange={(event) => changeTeam(event.currentTarget.value)}
                  disabled={pending}
                  required
                  className="h-11 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                  aria-invalid={errors.teamId ? true : undefined}
                  aria-describedby={
                    errors.teamId ? `${id}team-error` : undefined
                  }
                >
                  <option value="" disabled>
                    Choisissez une équipe
                  </option>
                  {teams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
                </select>
                <p className="text-sm text-muted-foreground">
                  Obligatoire. Vous ne pouvez réserver que pour vos équipes.
                </p>
                <FieldError id={`${id}team-error`} message={errors.teamId} />
                {teamNotice && !errors.teamId ? (
                  <p role="status" className="text-sm text-destructive">
                    {teamNotice}
                  </p>
                ) : null}
              </div>

              <FormError message={errors.form ?? errors.basket} />

              <p
                data-state={bookingWindow.state}
                className={cn(
                  "text-sm",
                  bookingWindow.state === "open"
                    ? "text-muted-foreground"
                    : "text-destructive",
                )}
              >
                {bookingWindowStatusMessage(bookingWindow)}
              </p>

              <Button
                type="submit"
                className="h-11 w-full"
                disabled={!canConfirm}
              >
                {pending ? "Confirmation…" : "Confirmer le panier"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function BasketLineRow({
  line,
  known,
  pending,
  onQuantity,
  onRemove,
}: {
  line: BasketLine;
  known?: BasketAvailabilityLine;
  pending: boolean;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const available = known?.availableQty;
  const excessive = available !== undefined && line.quantity > available;
  const unavailable = known !== undefined && !known.bookable;

  return (
    <li
      data-basket-line={line.variantId}
      data-excessive={excessive ? "true" : undefined}
      className={cn(
        "grid gap-2 rounded-lg border p-3",
        excessive && "border-destructive/40 bg-destructive/5",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-medium break-words">
            {known?.costumeModelName ?? line.costumeModelName}
          </span>
          <span className="block text-sm text-muted-foreground">
            Taille {known?.label ?? line.label}
          </span>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRemove}
          disabled={pending}
          aria-label={`Retirer ${known?.costumeModelName ?? line.costumeModelName} ${
            known?.label ?? line.label
          }`}
        >
          Retirer
        </Button>
      </div>

      <div className="flex items-end justify-between gap-3">
        <QuantityInput line={line} pending={pending} onCommit={onQuantity} />
        <span className="text-right text-sm">
          {unavailable ? (
            <span className="text-destructive">
              Cette taille n’est plus disponible.
            </span>
          ) : available === undefined ? (
            <span className="text-muted-foreground">Stock inconnu</span>
          ) : (
            <span
              className={cn(
                excessive ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {available} disponible{available > 1 ? "s" : ""}
            </span>
          )}
        </span>
      </div>

      {excessive ? (
        <p className="text-sm text-destructive">
          Vous en demandez {line.quantity}, il n’en reste que {available}.
        </p>
      ) : null}
      {unavailable ? (
        <p className="text-sm text-muted-foreground">
          Confirmez : cette ligne ne sera pas réservée et quittera le panier.
        </p>
      ) : null}
    </li>
  );
}

function QuantityInput({
  line,
  pending,
  onCommit,
}: {
  line: BasketLine;
  pending: boolean;
  onCommit: (quantity: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(String(line.quantity));

  useEffect(() => {
    setDraft(String(line.quantity));
  }, [line.quantity]);

  return (
    <div className="grid gap-1">
      <Label htmlFor={`${id}quantity`} className="text-xs">
        Quantité
      </Label>
      <Input
        id={`${id}quantity`}
        type="number"
        inputMode="numeric"
        min={1}
        value={draft}
        disabled={pending}
        onChange={(event) => {
          const value = event.currentTarget.value;
          setDraft(value);
          const quantity = Number(value);
          if (Number.isInteger(quantity) && quantity >= 1) {
            onCommit(quantity);
          }
        }}
        onBlur={() => setDraft(String(line.quantity))}
        className="h-9 w-20"
      />
    </div>
  );
}

function ConfirmationResult({ result }: { result: ResultView }) {
  return (
    <Card data-result={result.status}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold text-primary">
          Résultat de la confirmation
        </h2>
        <p className="text-sm text-muted-foreground">
          {result.status === "booked"
            ? "Réservation enregistrée. Voici ce qui a été réservé."
            : result.status === "already-booked"
              ? "Cette demande avait déjà été réservée. Voici le premier résultat."
              : "Aucune ligne n’a été réservée."}
        </p>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2">
          {result.lines.map(({ outcome, costumeModelName, label }) => (
            <li
              key={outcome.variantId}
              data-outcome={outcome.status}
              className="grid gap-1 rounded-lg border p-2"
            >
              <span className="font-medium break-words">
                {costumeModelName ? `${costumeModelName} — ` : ""}
                {label}
              </span>
              <OutcomeText outcome={outcome} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function OutcomeText({ outcome }: { outcome: LineOutcome }) {
  switch (outcome.status) {
    case "booked":
      return (
        <span className="text-sm">
          Réservé : {pieceCount(outcome.quantity)}.
        </span>
      );
    case "short":
      return outcome.available > 0 ? (
        <span className="text-sm">
          Non réservé : vous en demandiez {outcome.requested}, il en reste{" "}
          {outcome.available}. La ligne reste dans le panier avec{" "}
          {outcome.available}.
        </span>
      ) : (
        <span className="text-sm">
          Non réservé : vous en demandiez {outcome.requested}, il n’en reste
          aucun. La ligne a été retirée du panier.
        </span>
      );
    case "archived":
      return (
        <span className="text-sm text-muted-foreground">
          Non réservé : cette taille n’est plus proposée. La ligne a été retirée
          du panier.
        </span>
      );
    case "not-found":
      return (
        <span className="text-sm text-muted-foreground">
          Non réservé : cette taille n’existe plus. La ligne a été retirée du
          panier.
        </span>
      );
  }
}
