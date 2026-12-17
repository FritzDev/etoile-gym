"use client";

import { cn } from "cn";
import { PlusIcon, ShoppingBasketIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { FormError } from "@/components/form-message";
import { Hint } from "@/components/hint";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { useLeaveScreen } from "@/components/use-leave-screen";
import {
  applyConfirmationToStoredBasket,
  type Basket,
  basketStorageKey,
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
  basketAvailabilityFailedMessage,
  basketChooseTeamMessage,
  basketEmptyMessage,
  basketEmptyTitle,
  basketHoldsNoStockMessage,
  basketLostAnswerMessage,
  basketNoTeamMessage,
  basketNoTeamTitle,
  basketTeamChangedMessage,
} from "@/lib/basket/messages";
import type { BookingWindowStatus } from "@/lib/booking/booking-window";
import { bookingWindowStatusMessage } from "@/lib/booking/messages";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import {
  type ConfirmBasketErrors,
  confirmBasketFieldErrors,
  confirmBasketSchema,
} from "@/lib/reservations/confirmation-schemas";
import {
  type ConfirmBasketResult,
  confirmBasket,
  readBasketAvailability,
} from "./actions";
import { BasketLineRow } from "./basket-line";
import {
  ConfirmationResult,
  type ResultLine,
  type ResultView,
} from "./confirmation-result";
import { TeamPicker } from "./team-picker";

type Errors = ConfirmBasketErrors & { form?: string };

type Availability = {
  status: "loading" | "ready" | "failed";
  byId: Record<string, BasketAvailabilityLine>;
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
  windowStatus,
  teams,
}: {
  userId: string;
  windowStatus: BookingWindowStatus;
  // The account's own active teams, the only teams the basket may offer.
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
  // Set when the stored team can no longer be used: the lines stay, the person
  // picks another team before confirming.
  const [teamNotice, setTeamNotice] = useState<string>();
  const [availability, setAvailability] = useState<Availability>({
    status: "loading",
    byId: {},
  });
  const [bookingWindow, setBookingWindow] = useState(windowStatus);
  const [errors, setErrors] = useState<Errors>({});
  // Bumped on every failed submit that names the team, so an identical repeat
  // message still moves focus back to the chips.
  const [teamFocusSignal, setTeamFocusSignal] = useState(0);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ResultView | null>(null);
  // Bumped when the stock must be read again while the line ids stay the same:
  // coming back to the screen, or after a confirmation left lines short.
  const [stockRevision, setStockRevision] = useState(0);
  // A synchronous guard: two taps in the same tick would both pass a state
  // check, and a second request must never be sent.
  const sending = useRef(false);
  // A basket taken from storage is shown, not written back: reconciling its
  // team here must not overwrite what another tab saved.
  const skipNextWrite = useRef(false);
  // The revision whose stock was last read, and the ids that read covered, so
  // removing a line does not read every remaining line again.
  const lastStockRevision = useRef<number | null>(null);
  const readVariantIds = useRef<Set<string>>(new Set());
  // The result replaces the form: focus has to go somewhere on that swap
  // instead of the document.
  const resultHeading = useRef<HTMLHeadingElement>(null);
  // The fixed confirmation form, so its real height clears the footer even when
  // its notice wraps or an error block appears.
  const formRef = useRef<HTMLFormElement>(null);

  // The heading only exists once the result is rendered: focus it there.
  useEffect(() => {
    if (result) {
      resultHeading.current?.focus();
    }
  }, [result]);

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

  // An admin changed this account's teams after the page was loaded: only the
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

  // Another tab can change this account's stored basket: show what it saved,
  // and let the stock effect read any new size, so the next edit here keeps it
  // instead of writing an older copy back.
  useEffect(() => {
    if (!loaded) {
      return;
    }
    function onStorage(event: StorageEvent) {
      if (event.key !== null && event.key !== basketStorageKey(userId)) {
        return;
      }
      // A confirmation in flight owns the basket until its answer arrives.
      // Catch up with the other tab once the request ends.
      if (sending.current) {
        return;
      }
      const storage = phoneStorage();
      if (!storage) {
        return;
      }
      const ids = teamIdsKey === "" ? [] : teamIdsKey.split(",");
      const { basket: next, cleared } = reconcileBasketTeam(
        readBasket(storage, userId),
        ids,
      );
      currentBasket.current = next;
      // Reconciling the team is for this screen only: writing it back would
      // make two tabs with different team lists clear and reselect forever.
      skipNextWrite.current = true;
      setBasket(next);
      if (cleared) {
        setTeamNotice(basketTeamChangedMessage);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [loaded, teamIdsKey, userId]);

  useEffect(() => {
    const storage = phoneStorage();
    if (!loaded || !storage) {
      return;
    }
    if (skipNextWrite.current) {
      skipNextWrite.current = false;
      return;
    }
    writeBasket(storage, userId, basket);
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

  // After a confirmation ends without booking, catch up with what another tab
  // saved while this one was waiting, but keep this request's submission id so
  // a retry cannot book the same lines twice (stock rule 5).
  function syncAfterRequest(submissionId: string) {
    const storage = phoneStorage();
    if (!storage) {
      return;
    }
    const ids = teamIdsKey === "" ? [] : teamIdsKey.split(",");
    const { basket: stored, cleared } = reconcileBasketTeam(
      readBasket(storage, userId),
      ids,
    );
    const synced = basketWithSubmissionId(stored, submissionId);
    currentBasket.current = synced;
    setBasket(synced);
    if (cleared) {
      setTeamNotice(basketTeamChangedMessage);
    }
  }

  function fail(found: Errors, message: string) {
    setErrors(found);
    if (found.teamId) {
      setTeamFocusSignal((signal) => signal + 1);
    }
    toast.add({ title: message, type: "error" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !loaded) {
      return;
    }

    // No team is chosen by default: the button stays enabled, but a tap without
    // a team books nothing and sends focus back to the chips (decision 068).
    if (basket.teamId === null) {
      fail({ teamId: basketChooseTeamMessage }, basketChooseTeamMessage);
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
    const teamName =
      teams.find((team) => team.id === parsed.data.teamId)?.name ?? "";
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
      syncAfterRequest(parsed.data.submissionId);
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
      syncAfterRequest(parsed.data.submissionId);
      fail({ form: basketLostAnswerMessage }, basketLostAnswerMessage);
      return;
    }
    if (answer.status === "invalid") {
      syncAfterRequest(parsed.data.submissionId);
      const message = "La demande n’est pas valable. Rechargez la page.";
      fail({ form: message }, message);
      return;
    }
    if (answer.status === "invalid-fields") {
      syncAfterRequest(parsed.data.submissionId);
      const message =
        answer.errors.teamId ??
        answer.errors.basket ??
        answer.errors.lines?.[0] ??
        "Vérifiez le panier.";
      fail(answer.errors, message);
      return;
    }
    if (answer.status === "team-unavailable") {
      // Nothing was booked: the team left the account's list or was deactivated.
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
    setResult({ status: answer.status, teamName, lines: resultLines });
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
    bookingWindow.state === "open";
  const selectedTeam = teams.find((team) => team.id === basket.teamId);
  const linePieces = basket.lines.reduce(
    (total, line) => total + line.quantity,
    0,
  );
  const windowId = `${id}window`;
  const noTeam = loaded && teams.length === 0;
  const hasPicker = teams.length > 0;
  const showHint = loaded && basket.lines.length > 0;
  const showForm = showHint && hasPicker && result === null;
  const hasSideBottom = showForm || showHint;

  // Keep the footer's clearance above the fixed form's real height while it is
  // present; the form reports its height here whenever its notice wraps or an
  // error block appears, and other basket states keep the normal clearance.
  useEffect(() => {
    const form = showForm ? formRef.current : null;
    const root = document.documentElement;
    if (!form) {
      root.style.removeProperty("--basket-form-clearance");
      return;
    }
    const measure = () => {
      root.style.setProperty(
        "--basket-form-clearance",
        `max(17rem, calc(${form.getBoundingClientRect().height}px + 4.5rem))`,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(form);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--basket-form-clearance");
    };
  }, [showForm]);

  // On a phone the lines come before the form in the DOM, so the tab order is
  // the order of what is confirmed; the form is fixed at the bottom anyway.
  // The no-stock hint is moved above the lines with order-* inside the
  // contents wrapper, so the DOM order deliberately stays unchanged (a screen
  // reader reaches the hint after the lines). On a computer the picker and the
  // form share one side panel, split around the lines section, which stays in
  // the first column.
  return (
    <div
      className="grid gap-4 pb-24 lg:pb-0"
      data-basket-form={showForm ? "" : undefined}
    >
      {noTeam ? (
        <Hint tone="warning" live title={basketNoTeamTitle}>
          {basketNoTeamMessage}
        </Hint>
      ) : null}

      {result ? (
        <ConfirmationResult result={result} headingRef={resultHeading} />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-6 lg:gap-y-0">
        {hasPicker ? (
          <div
            className={cn(
              "order-1 lg:order-none lg:col-start-2 lg:row-start-1 lg:border lg:border-border lg:bg-card lg:p-5",
              hasSideBottom
                ? "lg:rounded-t-2xl lg:border-b-0"
                : "lg:rounded-2xl",
            )}
          >
            <TeamPicker
              teams={teams}
              teamId={basket.teamId}
              pending={pending}
              error={errors.teamId}
              notice={teamNotice}
              focusSignal={teamFocusSignal}
              onChange={changeTeam}
            />
          </div>
        ) : null}

        <section className="order-3 min-w-0 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <h2 className="sr-only">Lignes du panier</h2>
          {!loaded ? (
            <BasketSkeleton />
          ) : basket.lines.length === 0 ? (
            <EmptyBasket />
          ) : (
            <Card className="gap-0 overflow-hidden py-0">
              {availability.status === "failed" ? (
                <p className="border-b border-border px-3.5 py-2 text-sm text-status-danger-foreground">
                  {basketAvailabilityFailedMessage}
                </p>
              ) : null}
              <CardContent className="p-0">
                <ul>
                  {basket.lines.map((line) => (
                    <BasketLineRow
                      key={line.variantId}
                      line={line}
                      known={availability.byId[line.variantId]}
                      loading={availability.status === "loading"}
                      pending={pending}
                      onQuantity={(quantity) =>
                        changeQuantity(line.variantId, quantity)
                      }
                      onRemove={() => removeLine(line.variantId)}
                    />
                  ))}
                </ul>
              </CardContent>
              <Link
                href="/portal/catalogue"
                className="flex min-h-13 items-center justify-center gap-2 border-t border-border px-4 text-sm font-semibold text-primary"
              >
                <PlusIcon aria-hidden="true" className="size-4" />
                Ajouter d’autres costumes
              </Link>
            </Card>
          )}
        </section>

        {hasSideBottom ? (
          // On a phone this wrapper dissolves into the grid, so the hint it
          // holds can sit above the lines instead of under the fixed form,
          // which would hide its last line (the form is out of the flow there).
          // A computer keeps the one side panel under the picker.
          <div
            className={cn(
              "contents lg:order-none lg:col-start-2 lg:row-start-2 lg:grid lg:gap-4 lg:border lg:border-border lg:bg-card lg:px-5 lg:py-5",
              hasPicker ? "lg:rounded-b-2xl lg:border-t-0" : "lg:rounded-2xl",
            )}
          >
            {showForm ? (
              <form
                ref={formRef}
                method="post"
                noValidate
                onSubmit={submit}
                className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 grid gap-2.5 border-t border-border bg-card px-4 pt-3 pb-3 lg:static lg:z-auto lg:border-0 lg:bg-transparent lg:p-0"
              >
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">
                    {pieceCount(linePieces)} pour
                  </span>
                  <span className="min-w-0 truncate font-semibold">
                    {selectedTeam?.name ?? "Choisissez une équipe"}
                  </span>
                </div>

                <FormError message={errors.form ?? errors.basket} />

                <Hint
                  tone={bookingWindow.state === "open" ? "info" : "warning"}
                  className="p-2.5 text-[13px]"
                >
                  <span id={windowId}>
                    {bookingWindowStatusMessage(bookingWindow)}
                  </span>
                </Hint>

                <Button
                  type="submit"
                  className="h-12 w-full text-base"
                  disabled={!canConfirm}
                  aria-describedby={windowId}
                >
                  {pending ? "Confirmation…" : "Confirmer la réservation"}
                </Button>
              </form>
            ) : null}

            {showHint ? (
              // Above the lines on a phone: the fixed form covers the bottom of
              // the screen, so a note after them is only readable by scrolling.
              <Hint className="order-2 text-[13px] lg:order-none">
                {basketHoldsNoStockMessage}
              </Hint>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function EmptyBasket() {
  return (
    <Card className="py-0">
      <CardContent className="grid justify-items-center gap-3 px-5 py-9 text-center lg:py-16">
        <span
          aria-hidden="true"
          className="flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground lg:size-20"
        >
          <ShoppingBasketIcon className="size-8" />
        </span>
        <h2 className="font-heading text-lg font-semibold text-primary lg:text-xl">
          {basketEmptyTitle}
        </h2>
        <p className="max-w-md text-sm text-muted-foreground">
          {basketEmptyMessage}
        </p>
        <Link
          href="/portal/catalogue"
          className={buttonVariants({ className: "h-12 px-5 text-base" })}
        >
          Parcourir le catalogue
        </Link>
      </CardContent>
    </Card>
  );
}

// The lines live on the phone: before the browser has read them there is
// nothing to show, and an empty basket would be a lie.
function BasketSkeleton() {
  return (
    <Card className="py-0">
      <CardContent className="grid gap-3 p-4" role="status">
        <span className="sr-only">Chargement…</span>
        <div className="flex items-center gap-3">
          <Skeleton className="size-13 shrink-0 rounded-xl bg-muted" />
          <div className="grid gap-2">
            <Skeleton className="h-4 w-36 bg-muted" />
            <Skeleton className="h-3 w-24 bg-muted" />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="size-13 shrink-0 rounded-xl bg-muted" />
          <div className="grid gap-2">
            <Skeleton className="h-4 w-32 bg-muted" />
            <Skeleton className="h-3 w-20 bg-muted" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
