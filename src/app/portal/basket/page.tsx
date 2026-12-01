import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import { db } from "@/lib/core/db";
import { BasketScreen } from "./basket-screen";

export const metadata: Metadata = { title: "Panier" };

export default function BasketPage() {
  return (
    <Suspense fallback={<BasketSkeleton />}>
      <Basket />
    </Suspense>
  );
}

async function Basket() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below, which are the account's own.
  const user = await requireAccess("COACH");
  const [windowStatus, recentReservations] = await Promise.all([
    bookingWindowStatus(db),
    db.reservation.findMany({
      where: { coachId: user.id },
      select: { teamName: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  // The coach's earlier entries, newest first, without duplicates.
  const suggestedTeamNames = [
    ...new Set(recentReservations.map((reservation) => reservation.teamName)),
  ].slice(0, 10);

  return (
    <BasketScreen
      userId={user.id}
      windowStatus={windowStatus}
      suggestedTeamNames={suggestedTeamNames}
    />
  );
}

function BasketSkeleton() {
  return (
    <div className="grid gap-3" role="status">
      <span className="sr-only">Chargement…</span>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-24 bg-secondary" />
          <Skeleton className="h-4 w-full bg-secondary" />
        </CardHeader>
      </Card>
      <Skeleton className="h-40 w-full bg-secondary" />
    </div>
  );
}
