import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { PersonSummary } from "@/components/person-summary";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import { Section } from "@/components/section";
import { Card, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import { db } from "@/lib/core/db";
import { safeListHref } from "@/lib/core/list-url";
import { reservationIdSchema } from "@/lib/reservations/admin-reservation-schemas";
import {
  type AdminReservation,
  type AdminReservationLine,
  readAdminReservation,
} from "@/lib/reservations/admin-reservations";
import { AdminReservationActions } from "./reservation-actions";
import { ReturnForm } from "./return-form";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Remise" };

export default function AdminReservationPage({
  params,
  searchParams,
}: PageProps<"/portal/manage/reservations/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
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

  const openLines = reservation.lines.filter((line) => line.removedAt === null);
  const removedLines = reservation.lines.filter(
    (line) => line.removedAt !== null,
  );
  const pieces = openLines.reduce((total, line) => total + line.quantity, 0);
  // Only a RESERVED reservation still has costumes to give: on a cancelled
  // (stock already back), returned (stock settled at the return) one, "à
  // remettre" and its total would tell the admin to hand out what is not there
  // (docs/GLOSSARY.md, life cycle).
  const toHandOut = reservation.status === "RESERVED";
  const linesTitle = toHandOut
    ? "À remettre"
    : reservation.status === "CHECKED_OUT"
      ? "Costumes sortis"
      : reservation.status === "RETURNED"
        ? "Costumes rendus"
        : "Costumes";

  return (
    <div className="grid gap-3">
      <BackLink href={from} label="Réservations" />

      <Card data-reservation={reservation.id} data-status={reservation.status}>
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <h1 className="font-heading text-xl font-semibold break-words text-primary">
              {reservation.teamName}
            </h1>
            <ReservationStatusBadge status={reservation.status} />
          </div>
          <PersonSummary
            name={reservation.coachName}
            personRole={reservation.coachRole}
            teams={reservation.coachTeams}
          />
          <p className="text-sm text-muted-foreground">
            Réservée le {formatDateTime(reservation.createdAt)}
          </p>
        </CardHeader>
      </Card>

      <Section title={linesTitle}>
        {openLines.length === 0 ? (
          <p className="text-muted-foreground">
            {toHandOut
              ? "Aucune ligne à remettre sur cette réservation."
              : "Aucune ligne sur cette réservation."}
          </p>
        ) : (
          <>
            <ul className="grid gap-2">
              {openLines.map((line) => (
                <HandoutLine key={line.id} line={line} />
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">
              Total : {pieceCount(pieces)}.
            </p>
          </>
        )}
      </Section>

      {removedLines.length > 0 ? (
        <Section title="Lignes retirées">
          <ul className="grid gap-2">
            {removedLines.map((line) => (
              <HandoutLine key={line.id} line={line} removed />
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Sortie et retour">
        <p>{checkoutStateMessage(reservation)}</p>
        {reservation.status === "RESERVED" ? (
          <AdminReservationActions
            reservationId={reservation.id}
            teamName={reservation.teamName}
            coachName={reservation.coachName}
          />
        ) : null}
        {reservation.status === "CHECKED_OUT" && openLines.length > 0 ? (
          <ReturnForm
            reservationId={reservation.id}
            teamName={reservation.teamName}
            lines={openLines.map(
              ({ id, costumeModelName, label, quantity }) => ({
                lineId: id,
                costumeModelName,
                label,
                quantity,
              }),
            )}
          />
        ) : null}
      </Section>
    </div>
  );
}

// One line as the handout shows it: big enough to read on a phone, without
// having to scroll sideways. On a returned reservation, the line also says
// what came back and what did not.
function HandoutLine({
  line,
  removed = false,
}: {
  line: AdminReservationLine;
  removed?: boolean;
}) {
  const missing =
    line.returnedQty === null ? 0 : line.quantity - line.returnedQty;
  return (
    <li
      data-line={line.id}
      data-removed={removed ? "true" : undefined}
      className={
        removed
          ? "flex items-center justify-between gap-3 rounded-lg border bg-muted p-3 text-muted-foreground line-through"
          : "flex items-center justify-between gap-3 rounded-lg border p-3"
      }
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium break-words">
          {line.costumeModelName} — taille {line.label}
        </span>
        {line.returnedQty !== null ? (
          <span className="block text-sm text-muted-foreground">
            Rendues : {line.returnedQty}
            {missing > 0
              ? ` · manquant ou abîmé : ${missing}`
              : " · rien de manquant"}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 rounded-full bg-secondary px-3 py-1 font-heading text-lg font-semibold">
        {line.quantity}
      </span>
    </li>
  );
}

// What happened to the reservation, in the words of the life cycle table
// (docs/GLOSSARY.md), with the dates and the admins the database recorded. The
// database check says which status has which dates and admins
// (docs/DECISIONS.md, 028); the guards here only keep the screen honest if one
// is ever missing.
function checkoutStateMessage(reservation: AdminReservation) {
  const checkedOut = reservation.checkedOutAt
    ? `Sortie le ${formatDateTime(reservation.checkedOutAt)}${
        reservation.checkedOutByName
          ? ` par ${reservation.checkedOutByName}`
          : ""
      }.`
    : "";
  switch (reservation.status) {
    case "RESERVED":
      return "Pas encore sortie. Après la remise des costumes, marquez la sortie : la date et votre nom seront enregistrés.";
    case "CHECKED_OUT":
      return reservation.checkedOutAt
        ? `${checkedOut} Enregistrez le retour quand les costumes reviennent.`
        : "Sortie. Enregistrez le retour quand les costumes reviennent.";
    case "RETURNED":
      // The checkout sentence can be empty, exactly when its guard exists:
      // the parts join without leaving a stray space at the front.
      return [
        checkedOut,
        reservation.returnedAt
          ? `Rendue le ${formatDateTime(reservation.returnedAt)}${
              reservation.returnedByName
                ? ` par ${reservation.returnedByName}`
                : ""
            }.`
          : "Rendue.",
      ]
        .filter(Boolean)
        .join(" ");
    case "CANCELLED":
      return reservation.cancelledAt
        ? `Annulée le ${formatDateTime(reservation.cancelledAt)}.`
        : "Annulée.";
  }
}
