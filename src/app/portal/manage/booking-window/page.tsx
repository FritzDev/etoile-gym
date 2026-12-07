import type { Metadata } from "next";
import { Suspense } from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import { formatParisDateTimeInput } from "@/lib/core/dates";
import { db } from "@/lib/core/db";
import { BookingWindowForm } from "./booking-window-form";
import { BookingWindowState } from "./booking-window-state";

export const metadata: Metadata = { title: "Période de réservation" };

export default function BookingWindowPage() {
  return (
    <Suspense fallback={<BookingWindowSkeleton />}>
      <BookingWindowSettings />
    </Suspense>
  );
}

async function BookingWindowSettings() {
  await requireAccess("ADMIN");
  // Read at request time, from the database's clock, never from a cache
  // (docs/DECISIONS.md, 021).
  const status = await bookingWindowStatus(db);

  return (
    <div className="grid gap-4 lg:max-w-[60rem] lg:gap-5">
      <header className="flex items-start gap-3">
        <span className="lg:hidden">
          <RoundBackLink href="/portal/manage" label="Retour à la gestion" />
        </span>
        <div className="grid min-w-0 gap-1">
          <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
            Période de réservation
          </h1>
          <p className="hidden text-sm text-muted-foreground lg:block">
            Quand les coaches peuvent réserver de nouveaux costumes.
          </p>
        </div>
      </header>

      <BookingWindowState status={status} />

      <section className="grid gap-4 rounded-2xl border border-border bg-card p-4 lg:p-5">
        <div className="grid gap-1">
          <h2 className="font-heading text-[15px] font-semibold text-primary lg:text-base">
            Dates
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground lg:text-[13px]">
            Heures de Paris. Les réservations sont ouvertes de l’ouverture à la
            fermeture, sauf si un gestionnaire les ferme.
          </p>
        </div>
        <BookingWindowForm
          opensAt={
            status.window ? formatParisDateTimeInput(status.window.opensAt) : ""
          }
          closesAt={
            status.window
              ? formatParisDateTimeInput(status.window.closesAt)
              : ""
          }
        />
      </section>

      <p className="px-1 text-xs leading-relaxed text-muted-foreground lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-4 lg:text-[13px]">
        Fermer maintenant n’annule aucune réservation : les coaches ne peuvent
        simplement plus en créer. Les remises et les retours continuent.
      </p>
    </div>
  );
}

function BookingWindowSkeleton() {
  return (
    <div
      className="grid gap-4 lg:max-w-[60rem] lg:gap-5"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-7 w-56 rounded-lg bg-secondary lg:h-8" />
      <Skeleton className="h-60 w-full rounded-[20px] bg-secondary lg:h-52" />
      <div className="grid gap-4 rounded-2xl border border-border bg-card p-4 lg:p-5">
        <Skeleton className="h-4 w-16 rounded-md bg-secondary" />
        <Skeleton className="h-3 w-full max-w-md rounded-md bg-muted" />
        <div className="grid gap-3 lg:grid-cols-2">
          <Skeleton className="h-12 w-full rounded-xl bg-muted lg:h-11" />
          <Skeleton className="h-12 w-full rounded-xl bg-muted lg:h-11" />
        </div>
        <Skeleton className="h-12 w-full rounded-xl bg-secondary lg:ml-auto lg:h-11 lg:w-44" />
      </div>
    </div>
  );
}
