import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { PersonSummary } from "@/components/person-summary";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import { Section } from "@/components/section";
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
import {
  type AdminCoachGroup,
  type AdminReservation,
  hasActiveAdminFilters,
  listAdminReservations,
  parseAdminReservationFilters,
} from "@/lib/reservations/admin-reservations";
import { AdminReservationFilterForm } from "./reservation-filters";

export const metadata: Metadata = { title: "Réservations" };

export default function ManageReservationsPage({
  searchParams,
}: PageProps<"/portal/manage/reservations">) {
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Réservations
          </h1>
          <CardDescription>
            Trouvez ce que chaque équipe a réservé, puis marquez la sortie ou
            annulez.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<PageSkeleton />}>
        <ManageReservations searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ManageReservations({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/reservations">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const filters = parseAdminReservationFilters((await searchParams) ?? {});
  const groups = await listAdminReservations(db, filters);
  const active = hasActiveAdminFilters(filters);
  const count = groups.reduce(
    (total, group) => total + group.reservations.length,
    0,
  );

  return (
    <>
      <Card size="sm">
        <CardContent>
          <AdminReservationFilterForm
            key={JSON.stringify(filters)}
            filters={filters}
            active={active}
          />
        </CardContent>
      </Card>

      {groups.length === 0 ? (
        <EmptyState active={active} />
      ) : (
        <>
          <p className="px-1 text-sm text-muted-foreground">
            {count} réservation{count > 1 ? "s" : ""}
          </p>
          {groups.map((group) => (
            <CoachGroup key={group.coachId} group={group} />
          ))}
        </>
      )}
    </>
  );
}

function CoachGroup({ group }: { group: AdminCoachGroup }) {
  return (
    <Section
      heading={
        <PersonSummary
          headingLevel={2}
          name={group.coachName}
          personRole={group.coachRole}
          teams={group.coachTeams}
        />
      }
    >
      <ul className="grid gap-2">
        {group.reservations.map((reservation) => (
          <li key={reservation.id}>
            <ReservationRow reservation={reservation} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ReservationRow({ reservation }: { reservation: AdminReservation }) {
  const openLines = reservation.lines.filter((line) => line.removedAt === null);
  const pieces = openLines.reduce((total, line) => total + line.quantity, 0);

  return (
    <Link
      href={`/portal/manage/reservations/${reservation.id}`}
      data-reservation={reservation.id}
      data-status={reservation.status}
      className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-medium break-words">{reservation.teamName}</span>
        <span className="text-sm text-muted-foreground">
          {pieceCount(pieces)} · réservée le{" "}
          {formatDateTime(reservation.createdAt)}
        </span>
      </span>
      <ReservationStatusBadge status={reservation.status} />
      <ChevronRightIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    </Link>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <Card>
      <CardContent className="grid gap-2 text-center">
        <p className="font-medium">
          {active
            ? "Aucune réservation ne correspond à ces filtres."
            : "Aucune réservation pour le moment."}
        </p>
        {active ? (
          <>
            <p className="text-sm text-muted-foreground">
              Modifiez la recherche ou le statut.
            </p>
            <p>
              <Link href="/portal/manage/reservations" className="underline">
                Tout effacer
              </Link>
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
