import { Skeleton } from "@/components/ui/skeleton";

// The page while it loads: a title, a search and filters, then cards shaped
// like the catalogue and the lists' rows (docs/DECISIONS.md, 055). It is the
// shared placeholder for every route: a list page keeps its shape when the
// content arrives, while a form or detail page may reflow.
export function PageSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>

      <div className="grid gap-3">
        <Skeleton className="h-8 w-2/3 rounded-lg bg-secondary sm:h-9 sm:w-1/3" />
        <Skeleton className="h-12 w-full rounded-xl bg-secondary sm:max-w-sm" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-9 w-16 rounded-full bg-secondary" />
          <Skeleton className="h-9 w-20 rounded-full bg-secondary" />
          <Skeleton className="h-9 w-14 rounded-full bg-secondary" />
          <Skeleton className="h-9 w-28 rounded-full bg-secondary" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {["one", "two", "three", "four"].map((key) => (
          <div
            key={key}
            className="flex gap-3 rounded-2xl border border-border bg-card p-3"
          >
            <Skeleton className="size-20 shrink-0 rounded-xl bg-muted" />
            <div className="grid min-w-0 flex-1 content-center gap-2">
              <Skeleton className="h-3.5 w-4/5 rounded-md bg-secondary" />
              <Skeleton className="h-3 w-1/2 rounded-md bg-muted" />
              <Skeleton className="h-3 w-2/3 rounded-md bg-muted" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
