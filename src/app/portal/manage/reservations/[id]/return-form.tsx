"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";
import { closeInTransition } from "@/components/close-in-transition";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { pieceCount } from "@/lib/catalogue/article-labels";
import { labelWithSizeWord } from "@/lib/catalogue/sizes";
import { recordReturnSchema } from "@/lib/reservations/admin-reservation-schemas";
import { refusalMessage } from "@/lib/reservations/messages";
import { type RecordReturnActionResult, recordReturn } from "../actions";

// One open line as the return form shows it.
export type ReturnFormLine = {
  lineId: string;
  articleModelName: string;
  label: string;
  quantity: number;
};

// What the admin answered for one line, with what was booked.
type Answer = ReturnFormLine & { returnedQty: number };

function plural(count: number) {
  return count > 1 ? "s" : "";
}

// The return form of a checked-out reservation: the admin enters how many of
// each line came back, then confirms the summary of what did not. Nothing is
// sent before that confirmation, and nothing changes on this screen before
// the server has changed it (stock rule 10, no optimistic UI). The refreshed
// page shows what the database says.
export function ReturnForm({
  reservationId,
  teamName,
  lines,
  history,
}: {
  reservationId: string;
  teamName: string;
  lines: ReturnFormLine[];
  // The reservation's history, shown beside the form on a computer and under
  // it on a phone.
  history: ReactNode;
}) {
  const id = useId();
  const formId = `${id}form`;
  // Everything is entered as came back, the common case: the admin lowers
  // the quantities of what did not.
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      lines.map(({ lineId, quantity }) => [lineId, String(quantity)]),
    ),
  );
  // The answers once they are complete, waiting for the confirmation.
  const [reviewed, setReviewed] = useState<Answer[] | null>(null);
  const [pending, setPending] = useState(false);

  // The answer of one line, or null while it is empty or out of range. A
  // number input reports "" for a cleared field as well as for text it cannot
  // parse, and Number("") would read as 0 — a line where nothing came back.
  function returnedOf(line: ReturnFormLine) {
    const raw = (values[line.lineId] ?? "").trim();
    if (raw === "") {
      return null;
    }
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 && value <= line.quantity
      ? value
      : null;
  }

  function setQuantity(line: ReturnFormLine, next: number) {
    const clamped = Math.min(line.quantity, Math.max(0, next));
    setValues((current) => ({
      ...current,
      [line.lineId]: String(clamped),
    }));
  }

  function allBack() {
    setValues(
      Object.fromEntries(
        lines.map(({ lineId, quantity }) => [lineId, String(quantity)]),
      ),
    );
  }

  const returned = lines.map(returnedOf);
  const complete = returned.every((quantity) => quantity !== null);
  const missingLines = lines.filter((line, index) => {
    const quantity = returned[index];
    return quantity !== null && quantity < line.quantity;
  });
  const missingPieces = lines.reduce((total, line, index) => {
    const quantity = returned[index];
    return quantity === null
      ? total
      : total + Math.max(0, line.quantity - quantity);
  }, 0);

  const summary = !complete
    ? "Indiquez pour chaque ligne le nombre de pièces rendues."
    : missingLines.length === 0
      ? "Tout est revenu. La réservation sera fermée."
      : `${missingLines.length} ligne${plural(missingLines.length)} sur ${lines.length} ${
          missingLines.length > 1 ? "passent" : "passe"
        } en « Manquant ou abîmé » : ${pieceCount(missingPieces)} ${
          missingPieces > 1 ? "quitteront" : "quittera"
        } le stock. Action définitive.`;

  // What the form's answers become, or null when they cannot be sent. The
  // payload is checked with the same schema the Server Action checks, so the
  // screen and the action cannot disagree on what an answer is.
  const answersOf = (): Answer[] | null => {
    const integerToast = {
      title:
        "Indiquez pour chaque ligne le nombre de pièces rendues, en entier.",
      type: "error",
    } as const;
    if (lines.some(({ lineId }) => (values[lineId] ?? "").trim() === "")) {
      toast.add(integerToast);
      return null;
    }
    const parsed = recordReturnSchema.safeParse({
      reservationId,
      lines: lines.map(({ lineId }) => ({
        lineId,
        returnedQty: Number(values[lineId]),
      })),
    });
    if (!parsed.success) {
      toast.add(integerToast);
      return null;
    }
    // Zod keeps the array's order: each parsed answer is its line's answer.
    const answers = lines.map((line, index) => ({
      ...line,
      returnedQty: parsed.data.lines[index].returnedQty,
    }));
    const beyond = answers.find(
      ({ quantity, returnedQty }) => returnedQty > quantity,
    );
    if (beyond) {
      toast.add({
        title: `Une ligne indique ${beyond.returnedQty} rendues sur ${beyond.quantity} réservées.`,
        type: "error",
      });
      return null;
    }
    return answers;
  };

  // The summary the confirmation gives: what did not come back, named, and how
  // many lines go to « Manquant ou abîmé » before anything is sent.
  function summaryOf(answers: Answer[]) {
    const missing = answers.filter(
      ({ quantity, returnedQty }) => returnedQty < quantity,
    );
    if (missing.length === 0) {
      return `Tout est revenu de « ${teamName} » : la réservation sera fermée.`;
    }
    const pieces = missing.reduce(
      (total, { quantity, returnedQty }) => total + quantity - returnedQty,
      0,
    );
    return [
      `${missing.length} ligne${plural(missing.length)} sur ${answers.length} ${
        missing.length > 1 ? "passent" : "passe"
      } en « Manquant ou abîmé » (${pieceCount(pieces)}).`,
      ...missing.map(
        ({ articleModelName, label, quantity, returnedQty }) =>
          `${articleModelName} — taille ${label} : ${quantity - returnedQty} sur ${quantity}.`,
      ),
      "Ces pièces quitteront le stock et la réservation sera fermée.",
    ].join(" ");
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const answers = answersOf();
    if (answers) {
      setReviewed(answers);
    }
  }

  function fail(message: string) {
    // Close the question as well as the action's state: a failure toast under
    // an open modal is inert, and the toast names what to try again.
    closeInTransition(() => {
      setPending(false);
      setReviewed(null);
    });
    toast.add({ title: message, type: "error" });
  }

  async function record(answers: Answer[]) {
    setPending(true);
    let result: RecordReturnActionResult;
    try {
      result = await recordReturn({
        reservationId,
        lines: answers.map(({ lineId, returnedQty }) => ({
          lineId,
          returnedQty,
        })),
      });
    } catch {
      fail(refusalMessage("failed"));
      return;
    }
    closeInTransition(() => {
      setPending(false);
      setReviewed(null);
    });
    if (leaveWithoutAccess(result.status)) {
      return;
    }
    if (result.status === "returned") {
      const missing = answers.reduce(
        (total, { quantity, returnedQty }) => total + quantity - returnedQty,
        0,
      );
      toast.add({
        title:
          missing > 0
            ? `Retour enregistré. ${pieceCount(missing)} retirée${missing > 1 ? "s" : ""} du stock.`
            : "Retour enregistré.",
        type: "success",
      });
    } else {
      // The question is already closing; only say why it was refused.
      toast.add({ title: refusalMessage(result.status), type: "error" });
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <form
        id={formId}
        method="post"
        noValidate
        onSubmit={review}
        className="rounded-2xl border border-border bg-card p-4 lg:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="grid gap-0.5">
            <h2 className="font-heading text-base font-semibold text-primary">
              Pièces rendues
            </h2>
            <p className="text-[13px] text-muted-foreground">
              Indiquez pour chaque ligne le nombre de pièces rendues. Le reste
              sera compté comme manquant ou abîmé.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 px-3 text-[13px]"
            disabled={pending}
            onClick={allBack}
          >
            Tout est revenu
          </Button>
        </div>

        <ul className="mt-3 grid gap-2">
          {lines.map((line) => {
            const quantity = returnedOf(line);
            const missing = quantity === null ? null : line.quantity - quantity;
            return (
              <li
                key={line.lineId}
                data-return-line={line.lineId}
                className="grid gap-2 rounded-[10px] border border-border px-3 py-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium break-words">
                    {line.articleModelName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {labelWithSizeWord(line.label)} ·{" "}
                    {pieceCount(line.quantity)} sortie
                    {line.quantity > 1 ? "s" : ""}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Une pièce rendue de moins — ${line.articleModelName} — taille ${line.label}`}
                    className="size-11 text-lg font-semibold"
                    disabled={pending || (quantity ?? 0) <= 0}
                    onClick={() =>
                      setQuantity(line, (returnedOf(line) ?? 0) - 1)
                    }
                  >
                    −
                  </Button>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={line.quantity}
                    value={values[line.lineId] ?? ""}
                    aria-label={`Quantité rendue pour ${line.articleModelName} — taille ${line.label}`}
                    onChange={(event) => {
                      // Kept now: React clears currentTarget once this handler
                      // returns, and the updater below runs during the next
                      // render, not here (docs/lessons-learned.md, L28).
                      const value = event.currentTarget.value;
                      setValues((current) => ({
                        ...current,
                        [line.lineId]: value,
                      }));
                    }}
                    disabled={pending}
                    className="h-11 w-20 text-center"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Une pièce rendue de plus — ${line.articleModelName} — taille ${line.label}`}
                    className="size-11 text-lg font-semibold"
                    disabled={
                      pending || quantity === null || quantity >= line.quantity
                    }
                    onClick={() =>
                      setQuantity(line, (returnedOf(line) ?? line.quantity) + 1)
                    }
                  >
                    +
                  </Button>
                  <span
                    className={`ml-auto text-xs font-semibold ${
                      missing === null
                        ? "text-muted-foreground"
                        : missing > 0
                          ? "text-status-danger-foreground"
                          : "text-status-success-foreground"
                    }`}
                  >
                    {missing === null
                      ? "—"
                      : missing > 0
                        ? `${missing} manquant${plural(missing)}`
                        : "Complet"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </form>

      <aside className="grid gap-4">
        <section className="hidden gap-3 rounded-2xl border border-border bg-card p-5 lg:grid">
          <h2 className="font-heading text-sm font-semibold text-primary">
            Confirmer
          </h2>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {summary}
          </p>
          <Button
            type="submit"
            form={formId}
            className="h-12 w-full"
            disabled={pending}
          >
            Enregistrer le retour
          </Button>
        </section>
        {history}
      </aside>

      {/* The phone's main action, with the summary it applies. */}
      <div className="fixed inset-x-0 bottom-0 z-20 grid gap-2 border-t border-border bg-card p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <p className="text-[13px] leading-snug text-muted-foreground">
          {summary}
        </p>
        <Button
          type="submit"
          form={formId}
          className="h-12 w-full"
          disabled={pending}
        >
          Enregistrer le retour
        </Button>
      </div>

      <ConfirmDialog
        open={reviewed !== null}
        title="Enregistrer le retour ?"
        message={reviewed ? summaryOf(reviewed) : ""}
        subject={teamName}
        confirmLabel="Enregistrer le retour"
        cancelLabel="Annuler"
        pending={pending}
        onConfirm={() => {
          if (reviewed) {
            void record(reviewed);
          }
        }}
        onCancel={() => setReviewed(null)}
      />
    </div>
  );
}
