import { Skeleton } from "@/components/ui/skeleton";

export function PageSkeleton() {
  return (
    <div className="grid gap-3" role="status">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-8 w-1/2 bg-secondary" />
      <Skeleton className="h-24 w-full bg-secondary" />
    </div>
  );
}
