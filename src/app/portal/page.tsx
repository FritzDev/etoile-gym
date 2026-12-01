import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { BookingWindowNotice } from "./booking-window-notice";

export const metadata: Metadata = { title: "Accueil" };

export default function PortalHomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PortalHome />
    </Suspense>
  );
}

async function PortalHome() {
  const user = await requireAccess("COACH");

  return (
    <div className="grid gap-3">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold break-words text-primary">
            Bonjour {user.name}
          </h1>
          <CardDescription>Espace comité du club</CardDescription>
        </CardHeader>
        <CardContent>
          <p>Les outils du comité arriveront ici.</p>
        </CardContent>
      </Card>
      {/* Its own read, so a slow or failed query does not hold the greeting. */}
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <BookingWindowNotice />
      </Suspense>
    </div>
  );
}
