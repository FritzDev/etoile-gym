import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { Hint } from "@/components/hint";
import { PageSkeleton } from "@/components/page-skeleton";
import { Section } from "@/components/section";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import { bookingWindowStatusMessage } from "@/lib/booking/messages";
import { formatDateTime, formatParisDateTimeInput } from "@/lib/core/dates";
import { db } from "@/lib/core/db";
import { BookingWindowForm } from "./booking-window-form";
import { BookingWindowToggle } from "./booking-window-toggle";

export const metadata: Metadata = { title: "Période de réservation" };

export default function BookingWindowPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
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
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Période de réservation
          </h1>
          <CardDescription>
            Quand les coaches peuvent réserver de nouveaux costumes.
          </CardDescription>
        </CardHeader>
      </Card>

      <Section title="Maintenant">
        <p className="font-medium">{bookingWindowStatusMessage(status)}</p>
        {status.window?.closedAt ? (
          <p className="text-muted-foreground">
            Fermées par un gestionnaire le{" "}
            {formatDateTime(status.window.closedAt)}.
          </p>
        ) : null}
      </Section>

      <Section title="Dates">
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
      </Section>

      <Section title="Fermeture immédiate">
        {status.window ? (
          <BookingWindowToggle closed={status.window.closedAt !== null} />
        ) : (
          <Hint tone="warning">
            Enregistrez d’abord les dates d’ouverture et de fermeture.
          </Hint>
        )}
      </Section>
    </div>
  );
}
