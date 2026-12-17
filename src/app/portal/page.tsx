import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { requireAccess } from "@/lib/auth/session";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import { db } from "@/lib/core/db";
import {
  type MyReservationsHome,
  readMyReservationsHome,
} from "@/lib/reservations/my-reservations";
import {
  BookingWindowCard,
  HomeReservations,
  HomeReservationsTile,
} from "./home";
import { HomeBasketTile } from "./home-basket-tile";
import {
  HomeBookingWindowSkeleton,
  HomeReservationsSkeleton,
  HomeSkeleton,
  HomeTileSkeleton,
} from "./home-skeleton";

export const metadata: Metadata = { title: "Accueil" };

// One read per request, shared by the tile and the cards below. Each region
// keeps its own Suspense boundary, so a slow read only holds its own part; a
// read that fails shows the portal's error screen, which keeps the header and
// menu — and so the catalogue and the basket — around it (docs/DECISIONS.md,
// 021).
const readHomeReservations = cache((coachId: string) =>
  readMyReservationsHome(db, { coachId }),
);

export default function PortalHomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <PortalHome />
    </Suspense>
  );
}

async function PortalHome() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes first, so a
  // visitor never reaches the reads below.
  const user = await requireAccess("COACH");

  return (
    <div data-slot="home" className="grid gap-5 lg:gap-7">
      {/* The screen starts directly with its content; this hidden title keeps
          one <h1> for assistive technology without naming the signed-in user
          (the account menu shows their name). */}
      <h1 className="sr-only">Accueil</h1>

      <div className="grid gap-4 lg:grid-cols-3 lg:items-stretch lg:gap-5">
        {/* Its own read, so a slow query does not hold the first card, the
            basket tile or the card's links. */}
        <Suspense
          fallback={<HomeBookingWindowSkeleton className="lg:col-span-2" />}
        >
          <BookingWindowSection className="lg:col-span-2" />
        </Suspense>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-2 lg:gap-5">
          <HomeBasketTile userId={user.id} />
          <Suspense fallback={<HomeTileSkeleton />}>
            <HomeReservationsTileSection coachId={user.id} />
          </Suspense>
        </div>
      </div>

      <Suspense fallback={<HomeReservationsSkeleton />}>
        <HomeReservationsSection coachId={user.id} />
      </Suspense>
    </div>
  );
}

async function BookingWindowSection({ className }: { className?: string }) {
  const status = await bookingWindowStatus(db);
  return <BookingWindowCard status={status} className={className} />;
}

async function HomeReservationsTileSection({ coachId }: { coachId: string }) {
  const reservations = await readHomeReservations(coachId);
  return (
    <HomeReservationsTile
      count={reservations.inProgress}
      teamNames={teamNames(reservations)}
      truncated={reservations.inProgress > reservations.items.length}
    />
  );
}

async function HomeReservationsSection({ coachId }: { coachId: string }) {
  const { items } = await readHomeReservations(coachId);
  return <HomeReservations items={items} />;
}

function teamNames({ items }: MyReservationsHome) {
  return [...new Set(items.map(({ teamName }) => teamName))];
}
