import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAccess } from "@/lib/auth/session";
import { bookingWindowStatus } from "@/lib/booking/booking-window";
import { db } from "@/lib/core/db";
import { readMyReservationsHome } from "@/lib/reservations/my-reservations";
import {
  BookingWindowCard,
  HomeGreeting,
  HomeReservations,
  HomeReservationsTile,
} from "./home";
import { HomeBasketTile } from "./home-basket-tile";
import { HomeSkeleton } from "./home-skeleton";

export const metadata: Metadata = { title: "Accueil" };

export default function PortalHomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <PortalHome />
    </Suspense>
  );
}

async function PortalHome() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes first, so a
  // visitor never reaches either read below.
  const user = await requireAccess("COACH");
  // Both read the state as it is when the screen opens, never a cache
  // (docs/DECISIONS.md, 021).
  const [status, reservations] = await Promise.all([
    bookingWindowStatus(db),
    readMyReservationsHome(db, { coachId: user.id }),
  ]);
  const teamNames = [
    ...new Set(reservations.items.map(({ teamName }) => teamName)),
  ];

  return (
    <div data-slot="home" className="grid gap-5 lg:gap-7">
      <HomeGreeting name={user.name} />

      <div className="grid gap-4 lg:grid-cols-3 lg:items-stretch lg:gap-5">
        <BookingWindowCard status={status} className="lg:col-span-2" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-2 lg:gap-5">
          <HomeBasketTile userId={user.id} />
          <HomeReservationsTile
            count={reservations.inProgress}
            teamNames={teamNames}
          />
        </div>
      </div>

      <HomeReservations items={reservations.items} />
    </div>
  );
}
