import { cn } from "cn";
import { CalendarDaysIcon } from "lucide-react";
import Link from "next/link";
import { ReservationStatusBadge } from "@/components/reservation-status-badge";
import { StatusBadge } from "@/components/status-badge";
import type { BookingWindowStatus } from "@/lib/booking/booking-window";
import {
  bookingWindowClosedByHandMessage,
  bookingWindowPeriodMessage,
  bookingWindowStateLabel,
  bookingWindowStatusMessage,
} from "@/lib/booking/messages";
import type { StatusTone } from "@/lib/core/status-tones";
import type { MyReservation } from "@/lib/reservations/my-reservations";
import { HomeTile } from "./home-tile";

// The greeting. On a phone it sits on two lines, under the shell's logo, as
// the boards draw it; on a computer it is the page's one title. The whole
// string stays the heading's accessible name, which the sign-in flow and the
// tests look for.
export function HomeGreeting({ name }: { name: string }) {
  return (
    <h1
      aria-label={`Bonjour ${name}`}
      className="font-heading font-semibold text-primary"
    >
      <span className="block text-[13px] font-normal text-muted-foreground lg:hidden">
        Bonjour,
      </span>
      <span className="hidden lg:inline">Bonjour </span>
      <span className="block text-[17px] lg:inline lg:text-[28px] lg:font-bold lg:tracking-[-0.01em]">
        {name}
      </span>
    </h1>
  );
}

// The states a card can show. The label always names the state, so its tone
// only helps spot it (docs/DECISIONS.md, 041).
const bookingWindowTones: Record<BookingWindowStatus["state"], StatusTone> = {
  "not-configured": "neutral",
  "not-open": "information",
  open: "success",
  closed: "neutral",
};

// The state first, as every screen of the redesign says what decides what the
// coach can do before the content (docs/design/redesign/README.md).
export function BookingWindowCard({
  status,
  className,
}: {
  status: BookingWindowStatus;
  className?: string;
}) {
  const open = status.state === "open";
  const bookingWindow = status.window;

  return (
    <section
      data-slot="booking-window"
      data-state={status.state}
      data-closed-by={bookingWindow?.closedAt ? "hand" : undefined}
      aria-labelledby="booking-window-state"
      className={cn(
        "relative overflow-hidden rounded-[20px] p-5",
        open
          ? "bg-primary text-primary-foreground"
          : "border border-border bg-card text-card-foreground",
        "lg:p-7",
        className,
      )}
    >
      {open ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-8 -right-8 size-[140px] rounded-full bg-brand opacity-25 lg:-top-10 lg:-right-10 lg:size-[220px]"
        />
      ) : null}
      <div className="relative grid gap-3 lg:gap-4">
        <StatusBadge tone={bookingWindowTones[status.state]} className="w-fit">
          {bookingWindowStateLabel(status.state)}
        </StatusBadge>
        <div className="grid gap-1.5">
          <p
            id="booking-window-state"
            className="text-[22px] leading-tight font-bold text-balance lg:text-[30px]"
          >
            {bookingWindowStatusMessage(status)}
          </p>
          {bookingWindow ? (
            <p
              className={cn(
                "text-sm",
                open ? "text-primary-foreground/80" : "text-muted-foreground",
              )}
            >
              {bookingWindowPeriodMessage(bookingWindow)}
            </p>
          ) : null}
          {bookingWindow?.closedAt ? (
            <p className="text-sm text-muted-foreground">
              {bookingWindowClosedByHandMessage(bookingWindow.closedAt)}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <Link
            href="/portal/catalogue"
            className={cn(
              "inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-[15px] font-semibold focus-visible:ring-3 focus-visible:outline-none",
              open
                ? "bg-background text-primary hover:bg-secondary focus-visible:ring-primary-foreground/50"
                : "bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring/50",
            )}
          >
            Parcourir le catalogue
          </Link>
          {open ? null : (
            <Link
              href="/portal/basket"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-background px-4 text-[15px] font-semibold text-primary hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              Préparer le panier
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

// How many of the coach's reservations are still in progress. The team names
// come from the cards below, never from another read; when the count holds
// more reservations than the three cards show, « … » says the list goes on.
export function HomeReservationsTile({
  count,
  teamNames,
  truncated,
}: {
  count: number;
  teamNames: string[];
  truncated: boolean;
}) {
  const names = teamNames.join(", ");
  return (
    <HomeTile
      name="reservations"
      href="/portal/reservations"
      icon={CalendarDaysIcon}
      count={count}
      label="Réservations en cours"
      detail={
        teamNames.length === 0
          ? "Aucune pour le moment"
          : truncated
            ? `${names} …`
            : names
      }
    />
  );
}

// The in-progress reservations, as cards, with the way to the full list.
export function HomeReservations({ items }: { items: MyReservation[] }) {
  return (
    <section data-slot="home-reservations" className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-heading text-[17px] font-semibold text-primary lg:text-lg">
          Mes réservations
        </h2>
        <Link
          href="/portal/reservations"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          Tout voir
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground">Aucune réservation en cours.</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2 lg:gap-4">
          {items.map((reservation) => (
            <li key={reservation.id}>
              <ReservationSummaryCard reservation={reservation} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// The mock shows two lines and « À rendre après le gala »; the app keeps to
// what it knows, with the lines the coach still holds.
function lineSummary(lines: MyReservation["lines"]) {
  const open = lines.filter((line) => line.removedAt === null);
  if (open.length === 0) {
    return "Aucune ligne";
  }
  const shown = open
    .slice(0, 2)
    .map((line) => `${line.costumeModelName} ×${line.quantity}`);
  return open.length > shown.length
    ? `${shown.join(" · ")} · …`
    : shown.join(" · ");
}

function ReservationSummaryCard({
  reservation,
}: {
  reservation: MyReservation;
}) {
  return (
    <article
      data-slot="home-reservation"
      data-status={reservation.status}
      className="rounded-2xl border border-border bg-card p-4 lg:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[15px] font-semibold break-words text-primary lg:text-base">
          {reservation.teamName}
        </h3>
        <ReservationStatusBadge status={reservation.status} />
      </div>
      <p className="mt-2 text-[13px] break-words text-muted-foreground lg:text-sm">
        {lineSummary(reservation.lines)}
      </p>
    </article>
  );
}
