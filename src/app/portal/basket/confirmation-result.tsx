import { cn } from "cn";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import type { Ref } from "react";
import { StatusBadge } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import type { StatusTone } from "@/lib/core/status-tones";
import type { LineOutcome } from "@/lib/reservations/confirmation-schemas";

export type ResultLine = {
  outcome: LineOutcome;
  costumeModelName: string;
  label: string;
};

export type ResultView = {
  status: "booked" | "already-booked" | "nothing-booked";
  teamName: string;
  lines: ResultLine[];
};

// The label of each line the confirmation answered for. A short line is the
// one a coach has to look at, so it takes the danger tone (docs/DECISIONS.md,
// 041); a booked line takes information, and a size that left the catalogue is
// only an annotation (neutral).
const outcomeTones: Record<LineOutcome["status"], StatusTone> = {
  booked: "information",
  short: "danger",
  archived: "neutral",
  "not-found": "neutral",
};

const outcomeLabels: Record<LineOutcome["status"], string> = {
  booked: "Réservé",
  short: "Stock insuffisant",
  archived: "Taille archivée",
  "not-found": "Taille supprimée",
};

// What the confirmation answered, never what the screen hoped for: the server
// has already applied the basket when this shows (stock rule 10, no optimistic
// UI). Each line says what was booked or why it was not.
export function ConfirmationResult({
  result,
  onVerify,
  headingRef,
}: {
  result: ResultView;
  onVerify: () => void;
  // Focus lands on the heading when the result replaces the form.
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const bookedPieces = result.lines.reduce(
    (total, { outcome }) =>
      outcome.status === "booked" ? total + outcome.quantity : total,
    0,
  );
  const nothingBooked = result.status === "nothing-booked";
  const Icon = nothingBooked ? TriangleAlertIcon : CheckIcon;

  return (
    <Card data-result={result.status} className="border-border">
      <CardContent className="grid gap-4 p-4 lg:p-5">
        <div className="flex flex-col items-center gap-3 text-center lg:flex-row lg:text-left">
          <span
            aria-hidden="true"
            className={cn(
              "flex size-16 shrink-0 items-center justify-center rounded-full border",
              nothingBooked
                ? "border-status-warning-border bg-status-warning text-status-warning-foreground"
                : "border-status-success-border bg-status-success text-status-success-foreground",
            )}
          >
            <Icon className="size-7" />
          </span>
          <div className="grid gap-1">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="font-heading text-[22px] font-bold tracking-tight text-primary outline-none lg:text-2xl"
            >
              {nothingBooked
                ? "Aucune ligne réservée"
                : `${pieceCount(bookedPieces)} ${
                    bookedPieces > 1 ? "réservées" : "réservée"
                  }`}
            </h2>
            <p className="text-sm text-muted-foreground">{subtitle(result)}</p>
          </div>
        </div>

        <ul className="overflow-hidden rounded-xl border border-border">
          {result.lines.map(({ outcome, costumeModelName, label }) => {
            const short = outcome.status === "short";
            return (
              <li
                key={outcome.variantId}
                data-outcome={outcome.status}
                className={cn(
                  "grid gap-1 border-b border-border px-3.5 py-2.5 last:border-b-0",
                  short && "bg-status-danger",
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-semibold break-words">
                      {costumeModelName}
                    </span>
                    {label === "" ? null : (
                      <span
                        className={cn(
                          short
                            ? "text-status-danger-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {" "}
                        · {label}
                      </span>
                    )}
                  </span>
                  <StatusBadge
                    tone={outcomeTones[outcome.status]}
                    className={short ? "bg-card" : undefined}
                  >
                    {outcomeLabels[outcome.status]}
                  </StatusBadge>
                </div>
                <OutcomeText outcome={outcome} />
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/portal/reservations"
            className={buttonVariants({
              className: "h-12 flex-1 px-4 text-base sm:flex-none",
            })}
          >
            Voir mes réservations
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={onVerify}
            className="h-12 flex-1 px-4 text-base sm:flex-none"
          >
            Vérifier le panier
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function subtitle(result: ResultView) {
  switch (result.status) {
    case "booked": {
      const team = result.teamName === "" ? "" : `Pour ${result.teamName}. `;
      return `${team}Voici ce qui a été réservé.`;
    }
    case "already-booked":
      // The stored reservation's team is not in the answer: the team picked in
      // the basket now may differ from the one that was booked, so no team is
      // named here.
      return "Cette demande avait déjà été réservée. Voici le premier résultat.";
    case "nothing-booked":
      return "Aucune ligne n’a été réservée. Vérifiez le panier.";
  }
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
      return (
        <span className="text-sm text-status-danger-foreground">
          {outcome.available > 0
            ? `Il en reste ${outcome.available}, vous en demandiez ${outcome.requested}. Vérifiez le panier.`
            : `Il n’en reste aucun, vous en demandiez ${outcome.requested}. Vérifiez le panier.`}
        </span>
      );
    case "archived":
      return (
        <span className="text-sm text-muted-foreground">
          Cette taille n’est plus proposée. La ligne a été retirée du panier.
        </span>
      );
    case "not-found":
      return (
        <span className="text-sm text-muted-foreground">
          Cette taille n’existe plus. La ligne a été retirée du panier.
        </span>
      );
  }
}
