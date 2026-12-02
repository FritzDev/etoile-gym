import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { StatusBadge } from "@/components/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import { db } from "@/lib/core/db";
import { type LossLine, listLosses } from "@/lib/reservations/returns";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Manquants ou abîmés" };

export default function LossesPage() {
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Manquants ou abîmés
          </h1>
          <CardDescription>
            Ce qui n’est pas revenu d’une réservation rendue, et a quitté le
            stock.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<PageSkeleton />}>
        <Losses />
      </Suspense>
    </div>
  );
}

async function Losses() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const losses = await listLosses(db);

  if (losses.length === 0) {
    return (
      <Card>
        <CardContent>
          <p className="text-center">Aucun costume manquant ou abîmé.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <ul className="grid gap-2">
      {losses.map((loss) => (
        <li
          key={loss.lineId}
          data-loss={loss.lineId}
          className="grid gap-1 rounded-lg border p-3"
        >
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium break-words">
              {loss.costumeModelName} — taille {loss.label}
            </span>
            <StatusBadge tone="danger" className="px-2 text-xs">
              Manquant ou abîmé
            </StatusBadge>
          </span>
          <span className="text-sm text-muted-foreground">
            {pieceCount(loss.missingQty)} · « {loss.teamName} » · coach{" "}
            {loss.coachName}
          </span>
          <span className="text-sm text-muted-foreground">
            {recordedMessage(loss)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// When and by whom the return was recorded. The database check for RETURNED
// guarantees both; the guards only keep the screen honest if one is ever
// missing, the way the handout page guards its dates and names: no made-up
// value, no stray space.
function recordedMessage(loss: LossLine) {
  const when = loss.returnedAt
    ? ` enregistré le ${formatDateTime(loss.returnedAt)}`
    : " enregistré";
  const who = loss.returnedByName ? ` par ${loss.returnedByName}` : "";
  return `Retour${when}${who}, sur ${pieceCount(loss.quantity)} réservée${
    loss.quantity > 1 ? "s" : ""
  }.`;
}
