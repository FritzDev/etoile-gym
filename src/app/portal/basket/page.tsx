import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import { db } from "@/lib/core/db";
import { listActiveTeamsForAccount } from "@/lib/teams/teams";
import { BasketScreen } from "./basket-screen";

export const metadata: Metadata = { title: "Panier" };

export default function BasketPage() {
  return (
    <div className="grid gap-4" data-basket-page>
      <h1 className="font-heading text-[26px] font-bold tracking-tight text-primary lg:text-[28px]">
        Panier
      </h1>
      <Suspense fallback={<BasketSkeleton />}>
        <Basket />
      </Suspense>
    </div>
  );
}

async function Basket() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below, which are the account's own.
  const user = await requireAccess("COACH");
  const [windowStatus, teams] = await Promise.all([
    bookingWindowStatus(db),
    listActiveTeamsForAccount(db, user.id),
  ]);

  return (
    <BasketScreen userId={user.id} windowStatus={windowStatus} teams={teams} />
  );
}

function BasketSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <div className="flex gap-2">
        <Skeleton className="h-11 flex-1 rounded-xl bg-secondary" />
        <Skeleton className="h-11 flex-1 rounded-xl bg-secondary" />
      </div>
      <Card className="gap-0 py-0">
        <CardHeader className="gap-2 p-4">
          <Skeleton className="h-4 w-40 bg-secondary" />
          <Skeleton className="h-3 w-28 bg-muted" />
        </CardHeader>
        <div className="grid gap-3 p-4">
          <Skeleton className="h-11 w-full rounded-xl bg-muted" />
          <Skeleton className="h-11 w-full rounded-xl bg-muted" />
        </div>
      </Card>
    </div>
  );
}
