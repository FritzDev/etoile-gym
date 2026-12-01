"use client";

import { type FormEvent, useId, useState } from "react";
import { ConfirmStep } from "@/components/confirm-step";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { refusalMessage } from "@/lib/reservations/messages";
import { type RecordReturnActionResult, recordReturn } from "../actions";

// One open line as the return form shows it.
export type ReturnFormLine = {
  lineId: string;
  costumeModelName: string;
  label: string;
  quantity: number;
};

// What the admin answered for one line, with what was booked.
type Answer = ReturnFormLine & { returnedQty: number };

// The return form of a checked-out reservation: the admin enters how many of
// each line came back, then confirms the summary of what did not. Nothing is
// sent before that confirmation, and nothing changes on this screen before
// the server has changed it (stock rule 10, no optimistic UI). The refreshed
// page shows what the database says.
export function ReturnForm({
  reservationId,
  teamName,
  lines,
}: {
  reservationId: string;
  teamName: string;
  lines: ReturnFormLine[];
}) {
  const id = useId();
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

  const answersOf = (): Answer[] | null => {
    const answers = lines.map(({ lineId, ...line }) => ({
      ...line,
      lineId,
      returnedQty: Number(values[lineId]),
    }));
    if (
      answers.some(
        ({ returnedQty }) => !Number.isInteger(returnedQty) || returnedQty < 0,
      )
    ) {
      toast.add({
        title:
          "Indiquez pour chaque ligne le nombre de pièces rendues, en entier.",
        type: "error",
      });
      return null;
    }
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

  // The summary the criterion asks for: what did not come back, named, before
  // anything is sent.
  function summaryOf(answers: Answer[]) {
    const missing = answers.filter(
      ({ quantity, returnedQty }) => returnedQty < quantity,
    );
    if (missing.length === 0) {
      return `Tout est revenu de « ${teamName} » : la réservation sera fermée.`;
    }
    return [
      `Manquant ou abîmé dans « ${teamName} » :`,
      ...missing.map(
        ({ costumeModelName, label, quantity, returnedQty }) =>
          `${costumeModelName} — taille ${label} : ${quantity - returnedQty} sur ${quantity}.`,
      ),
      "Ces quantités quitteront le stock et la réservation sera fermée.",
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
    setPending(false);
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
    setPending(false);
    setReviewed(null);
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
      fail(refusalMessage(result.status));
    }
  }

  if (reviewed) {
    return (
      <ConfirmStep
        message={summaryOf(reviewed)}
        pending={pending}
        onConfirm={() => void record(reviewed)}
        onCancel={() => setReviewed(null)}
      />
    );
  }

  return (
    <form method="post" noValidate onSubmit={review} className="grid gap-3">
      <ul className="grid gap-2">
        {lines.map((line) => (
          <li
            key={line.lineId}
            data-return-line={line.lineId}
            className="grid gap-1 rounded-lg border p-3"
          >
            <span className="font-medium break-words">
              {line.costumeModelName} — taille {line.label}
            </span>
            <span className="text-sm text-muted-foreground">
              {pieceCount(line.quantity)} réservée
              {line.quantity > 1 ? "s" : ""}.
            </span>
            <div className="flex items-center gap-2">
              <Label htmlFor={`${id}${line.lineId}`} className="shrink-0">
                Quantité rendue
              </Label>
              <Input
                id={`${id}${line.lineId}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={line.quantity}
                value={values[line.lineId] ?? ""}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    [line.lineId]: event.currentTarget.value,
                  }))
                }
                disabled={pending}
                className="h-11 w-24"
              />
            </div>
          </li>
        ))}
      </ul>
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        Enregistrer le retour
      </Button>
    </form>
  );
}
