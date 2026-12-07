import { Skeleton } from "@/components/ui/skeleton";

// The home screen while its read runs: the greeting, the booking-window card,
// the two tiles and the reservations, in the places they will take
// (docs/design/redesign/README.md, "Shared" → Loading and error).
export function HomeSkeleton() {
  return (
    <div className="grid gap-5 lg:gap-7" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>

      <Skeleton className="h-6 w-40 rounded-md bg-secondary lg:h-9 lg:w-56" />

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-5">
        <Skeleton className="h-52 w-full rounded-[20px] bg-secondary lg:col-span-2 lg:h-64" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-2 lg:gap-5">
          <Skeleton className="h-32 rounded-2xl bg-secondary" />
          <Skeleton className="h-32 rounded-2xl bg-secondary" />
        </div>
      </div>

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
    </div>
  );
}
