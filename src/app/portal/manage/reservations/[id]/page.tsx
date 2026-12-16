import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PersonSummary } from "@/components/person-summary";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import { ManageCrumb } from "@/components/shell/manage-crumb";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import { db } from "@/lib/core/db";
import { safeListHref } from "@/lib/core/list-url";
import { reservationIdSchema } from "@/lib/reservations/admin-reservation-schemas";
import { readAdminReservation } from "@/lib/reservations/admin-reservations";
import {
  nextAdminReservationAction,
  openReservationLines,
} from "@/lib/reservations/reservation-actions";
import { AdminReservationActions } from "./reservation-actions";
import {
  LineRow,
  ReservationHistory,
  ReservationLinesCard,
  ReservationSteps,
} from "./reservation-detail-parts";
import { ReturnForm } from "./return-form";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Remise" };

export default function AdminReservationPage({
  params,
  searchParams,
}: PageProps<"/portal/manage/reservations/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <Handout params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Handout({
  params,
  searchParams,
}: Pick<
  PageProps<"/portal/manage/reservations/[id]">,
  "params" | "searchParams"
>) {
  await requireAccess("ADMIN");
  const id = reservationIdSchema.safeParse((await params).id);
  const reservation = id.success
    ? await readAdminReservation(db, id.data)
    : null;
  if (!reservation) {
    notFound();
  }
  const from = safeListHref(
    (await searchParams).from,
    "/portal/manage/reservations",
  );

  const action = nextAdminReservationAction(reservation);
  const openLines = openReservationLines(reservation.lines);
  const removedLines = reservation.lines.filter(
    (line) => line.removedAt !== null,
  );
  const pieces = openLines.reduce((total, line) => total + line.quantity, 0);
  // Only a RESERVED reservation still has costumes to give: on a cancelled
  // (stock already back), returned (stock settled at the return) one, "à
  // remettre" and its total would tell the admin to hand out what is not there
  // (docs/GLOSSARY.md, life cycle).
  const toHandOut = action === "check-out";
  const linesTitle = toHandOut
    ? "À remettre"
    : reservation.status === "CHECKED_OUT"
      ? "Costumes sortis"
      : reservation.status === "RETURNED"
        ? "Costumes rendus"
        : "Costumes";
  // The same action the list offers: a return needs a line still open.
  const returning = action === "return";

  const removed =
    removedLines.length > 0 ? (
      <section className="rounded-2xl border border-border bg-card p-4 lg:p-5">
        <h2 className="font-heading text-base font-semibold text-primary">
          Lignes retirées
        </h2>
        <ul className="mt-3 grid gap-2">
          {removedLines.map((line) => (
            <LineRow key={line.id} line={line} removed />
          ))}
        </ul>
      </section>
    ) : null;

  return (
    <div className="grid gap-4">
      <ManageCrumb label={reservation.teamName} />
      <div>
        <BackLink href={from} label="Retour aux réservations" />
      </div>

      <header
        data-reservation={reservation.id}
        data-status={reservation.status}
        className="grid gap-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="grid min-w-0 gap-1">
            <h1 className="font-heading text-xl font-bold break-words text-primary lg:text-[28px]">
              {reservation.teamName}
            </h1>
            <PersonSummary
              name={reservation.coachName}
              personRole={reservation.coachRole}
              teams={reservation.coachTeams}
              className="text-sm"
            />
            <p className="text-sm text-muted-foreground">
              Réservée le {formatDateTime(reservation.createdAt)}
              {openLines.length > 0 ? ` · ${pieceCount(pieces)}` : ""}
            </p>
          </div>
          <ReservationStatusBadge status={reservation.status} />
        </div>
        <ReservationSteps reservation={reservation} />
      </header>

      {returning ? (
        <ReturnForm
          reservationId={reservation.id}
          teamName={reservation.teamName}
          lines={openLines.map(({ id, costumeModelName, label, quantity }) => ({
            lineId: id,
            costumeModelName,
            label,
            quantity,
          }))}
          history={<ReservationHistory reservation={reservation} />}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <div className="grid gap-4">
            <ReservationLinesCard
              title={linesTitle}
              lines={openLines}
              emptyMessage={
                toHandOut
                  ? "Aucune ligne à remettre sur cette réservation."
                  : "Aucune ligne sur cette réservation."
              }
            />
            {removed}
          </div>
          <aside className="grid gap-4">
            {toHandOut ? (
              <AdminReservationActions
                reservationId={reservation.id}
                teamName={reservation.teamName}
                coachName={reservation.coachName}
                version={reservation.updatedAt.toISOString()}
              />
            ) : null}
            <ReservationHistory reservation={reservation} />
          </aside>
        </div>
      )}

      {returning ? removed : null}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-8 w-48 bg-secondary" />
      <div className="grid gap-2">
        <Skeleton className="h-5 w-40 bg-secondary" />
        <Skeleton className="h-4 w-64 bg-muted" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        {["one", "two", "three"].map((key) => (
          <div key={key} className="grid gap-2">
            <Skeleton className="h-1.5 w-full rounded-full bg-secondary" />
            <Skeleton className="h-3 w-16 bg-muted" />
            <Skeleton className="h-3 w-24 bg-muted" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        <Skeleton className="h-5 w-32 bg-secondary" />
        {["one", "two", "three"].map((key) => (
          <Skeleton key={key} className="h-14 w-full rounded-[10px] bg-muted" />
        ))}
      </div>
      <div className="grid gap-2 rounded-2xl border border-border bg-card p-4">
        <Skeleton className="h-4 w-24 bg-secondary" />
        <Skeleton className="h-3 w-full bg-muted" />
        <Skeleton className="h-3 w-3/4 bg-muted" />
      </div>
    </div>
  );
}
