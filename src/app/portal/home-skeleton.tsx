import { cn } from "cn";
import { Skeleton } from "@/components/ui/skeleton";

// The home screen while its reads run: the greeting, the booking-window card,
// the two tiles and the reservations, in the places they will take
// (docs/design/redesign/README.md, "Shared" → Loading and error). Each region
// also has its own fallback below, so one slow read only holds its own part.
export function HomeSkeleton() {
  return (
    <div
      data-slot="home"
      className="grid gap-5 lg:gap-7"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Chargement…</span>

      <Skeleton className="h-6 w-40 rounded-md bg-secondary lg:h-9 lg:w-56" />

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-5">
        <HomeBookingWindowSkeleton className="lg:col-span-2" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-2 lg:gap-5">
          <HomeTileSkeleton />
          <HomeTileSkeleton />
        </div>
      </div>

      <HomeReservationsSkeleton />
    </div>
  );
}

export function HomeBookingWindowSkeleton({
  className,
}: {
  className?: string;
}) {
  return (
    <Skeleton
      className={cn(
        "h-52 w-full rounded-[20px] bg-secondary lg:h-64",
        className,
      )}
    />
  );
}

export function HomeTileSkeleton() {
  return <Skeleton className="h-32 rounded-2xl bg-secondary" />;
}

export function HomeReservationsSkeleton() {
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-5 w-40 rounded-md bg-secondary" />
        <Skeleton className="h-5 w-16 rounded-md bg-secondary" />
      </div>
      <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
        {["one", "two"].map((key) => (
          <Skeleton key={key} className="h-24 rounded-2xl bg-secondary" />
        ))}
      </div>
    </div>
  );
}
