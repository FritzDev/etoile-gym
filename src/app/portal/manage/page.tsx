import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import type { BookingWindowStatus } from "@/lib/booking/booking-window";
import {
  bookingWindowChip,
  bookingWindowShortLabel,
  bookingWindowStatusMessage,
} from "@/lib/booking/messages";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { db } from "@/lib/core/db";
import {
  reservationStatusTones,
  type StatusTone,
} from "@/lib/core/status-tones";
import {
  type ManageActionReservation,
  type ManageCounters,
  readManageOverview,
} from "@/lib/reservations/manage-overview";

export const metadata: Metadata = { title: "Gestion" };

export default function ManagePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Manage />
    </Suspense>
  );
}

async function Manage() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const overview = await readManageOverview(db);

  return (
    <div className="grid gap-3">
      <header className="flex flex-wrap items-start justify-between gap-3 lg:flex-nowrap lg:items-center">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/portal"
            aria-label="Retour à l’accueil"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden"
          >
            <ArrowLeftIcon aria-hidden="true" className="size-5" />
          </Link>
          <h1 className="font-heading text-[26px] font-bold tracking-[-0.01em] text-primary lg:text-[28px]">
            Gestion
          </h1>
        </div>
        <BookingWindowChip status={overview.booking} />
      </header>

      <Counters counters={overview.counters} />

      {/* On a computer the board keeps the wide table for the reservations to
          handle; the sections sit under it, as three cards. A phone has the
          counters and the sections only (docs/design/redesign/README.md). */}
      <ReservationsToHandle items={overview.toHandle} />
      <ManageSections counters={overview.counters} booking={overview.booking} />
    </div>
  );
}

// The four counters, each a link to the list it counts. The database counts
// them (src/lib/reservations/manage-overview.ts); the tone is the one its
// status takes (docs/DECISIONS.md, 041).
function Counters({ counters }: { counters: ManageCounters }) {
  const links: {
    key: string;
    href: string;
    label: string;
    tag: string;
    tone: StatusTone;
    count: number;
  }[] = [
    {
      key: "reserved",
      href: "/portal/manage/reservations",
      label: "À remettre",
      tag: "Réservé",
      tone: reservationStatusTones.RESERVED,
      count: counters.reserved,
    },
    {
      key: "checked-out",
      href: "/portal/manage/reservations?status=CHECKED_OUT",
      label: "Chez les équipes",
      tag: "Sorti",
      tone: reservationStatusTones.CHECKED_OUT,
      count: counters.checkedOut,
    },
    {
      key: "returned",
      href: "/portal/manage/reservations?status=RETURNED",
      label: "Rendus",
      tag: "Rendu",
      tone: reservationStatusTones.RETURNED,
      count: counters.returned,
    },
    {
      key: "losses",
      href: "/portal/manage/losses",
      label: "Manquants ou abîmés",
      tag: "Manquant ou abîmé",
      tone: "danger",
      count: counters.losses,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-4">
      {links.map(({ key, href, label, tag, tone, count }) => (
        <Link
          key={key}
          href={href}
          data-counter={key}
          data-count={count}
          className="flex min-h-[84px] flex-col justify-between gap-2 rounded-2xl border border-border bg-card p-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:min-h-28 lg:p-[18px]"
        >
          <span className="hidden text-[13px] text-muted-foreground lg:block">
            {label}
          </span>
          <span className="font-heading text-[26px] font-bold leading-none lg:text-[30px]">
            {count}
          </span>
          <StatusBadge
            tone={tone}
            className="self-start px-2 text-[11px] lg:px-2.5 lg:text-xs"
          >
            <span className="lg:hidden">{label}</span>
            <span className="hidden lg:inline">{tag}</span>
          </StatusBadge>
        </Link>
      ))}
    </div>
  );
}

// The booking window's current state, and the way to its screen. Its words say
// the state; the tone only helps tell it apart (docs/DECISIONS.md, 041, 055).
function BookingWindowChip({ status }: { status: BookingWindowStatus }) {
  const { label, tone } = bookingWindowChip(status);

  return (
    <Link
      href="/portal/manage/booking-window"
      title={bookingWindowStatusMessage(status)}
      className="inline-flex min-h-11 shrink-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <StatusBadge
        tone={tone}
        className="flex min-h-8 items-center gap-1.5 px-3 text-xs"
      >
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        {label}
      </StatusBadge>
    </Link>
  );
}

// The three Gestion sections, the same groups as the side menu. On a phone they
// are the way to every screen; on a computer they sit beside the reservations
// that need an action (docs/DECISIONS.md, 055).
function ManageSections({
  counters,
  booking,
}: {
  counters: ManageCounters;
  booking: BookingWindowStatus;
}) {
  return (
    <div className="grid gap-2 lg:grid-cols-3 lg:items-start lg:gap-4">
      <ManageSection title="Pilotage">
        <ManageLink
          href="/portal/manage/reservations"
          label="Réservations"
          meta={`${counters.reserved} à remettre`}
        />
        <ManageLink
          href="/portal/manage/booking-window"
          label="Période de réservation"
          meta={bookingWindowShortLabel(booking)}
        />
        <ManageLink href="/portal/manage/losses" label="Manquants ou abîmés" />
      </ManageSection>
      <ManageSection title="Catalogue">
        <ManageLink href="/portal/manage/catalogue" label="Articles" />
        <ManageLink href="/portal/manage/categories" label="Catégories" />
        <ManageLink href="/portal/manage/colours" label="Couleurs" />
      </ManageSection>
      <ManageSection title="Club">
        <ManageLink href="/portal/manage/accounts" label="Comptes" />
        <ManageLink href="/portal/manage/teams" label="Équipes" />
      </ManageSection>
    </div>
  );
}

function ManageSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-1">
      <h2 className="px-1 text-xs font-semibold text-muted-foreground">
        {title}
      </h2>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {children}
      </div>
    </section>
  );
}

function ManageLink({
  href,
  label,
  meta,
}: {
  href: string;
  label: string;
  meta?: string;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-12 items-center gap-3 border-b border-muted px-3.5 last:border-b-0 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="min-w-0 flex-1 text-[15px] font-medium">{label}</span>
      {meta ? (
        <span className="text-[13px] text-muted-foreground">{meta}</span>
      ) : null}
      <ChevronRightIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    </Link>
  );
}

// The reservations that still need a handout or a return, on a computer. A
// phone reaches them from the counter or the list: the board keeps this table
// for the wide layout (docs/design/redesign/README.md, Gestion).
function ReservationsToHandle({ items }: { items: ManageActionReservation[] }) {
  return (
    <Card className="hidden lg:block">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-base font-semibold text-primary">
            Réservations à traiter
          </h2>
          <Link
            href="/portal/manage/reservations?status=all"
            className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            Ouvrir la liste
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-muted-foreground">
            Aucune réservation n’attend une remise ou un retour.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-semibold">Équipe</th>
                  <th className="px-3 py-2 font-semibold">Coach</th>
                  <th className="px-3 py-2 font-semibold">Articles</th>
                  <th className="px-3 py-2 font-semibold">Statut</th>
                  <th className="px-4 py-2 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((reservation) => (
                  <tr
                    key={reservation.id}
                    data-action-reservation={reservation.id}
                    data-status={reservation.status}
                    className="border-t border-muted"
                  >
                    <td className="px-4 py-3 font-semibold">
                      {reservation.teamName}
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      {reservation.coachName}
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      {pieceCount(reservation.pieces)} ·{" "}
                      {reservation.modelCount} modèle
                      {reservation.modelCount > 1 ? "s" : ""}
                    </td>
                    <td className="px-3 py-3">
                      <ReservationStatusBadge status={reservation.status} />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Link
                        href={`/portal/manage/reservations/${reservation.id}`}
                        data-action={reservation.status}
                        className="inline-flex min-h-11 items-center gap-1 rounded-[10px] border border-border bg-card px-3 text-[13px] font-medium text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        {reservation.status === "CHECKED_OUT"
                          ? "Enregistrer le retour"
                          : "Marquer sorti"}
                        <ChevronRightIcon
                          aria-hidden="true"
                          className="size-4"
                        />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
