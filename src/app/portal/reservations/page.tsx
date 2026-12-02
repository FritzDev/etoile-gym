import type { Metadata } from "next";
import { Suspense } from "react";
import { Hint } from "@/components/hint";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { listMyReservations } from "@/lib/reservations/my-reservations";
import { ReservationCard } from "./reservation-card";

export const metadata: Metadata = { title: "Mes réservations" };

export default function ReservationsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MyReservations />
    </Suspense>
  );
}

async function MyReservations() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is the account's own and never cached.
  const user = await requireAccess("COACH");
  const reservations = await listMyReservations(db, { coachId: user.id });

  return (
    <div className="grid gap-3">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Mes réservations
          </h1>
          <Hint>
            Tant qu’une réservation est réservée, vous pouvez annuler ou retirer
            une ligne, même après la fermeture des réservations.
          </Hint>
        </CardHeader>
        <CardContent>
          <p className="text-sm">
            {reservations.length === 0
              ? "Aucune réservation pour le moment."
              : `${reservations.length} réservation${reservations.length > 1 ? "s" : ""}.`}
          </p>
        </CardContent>
      </Card>
      {reservations.map((reservation) => (
        <ReservationCard key={reservation.id} reservation={reservation} />
      ))}
    </div>
  );
}
