import { Skeleton } from "@/components/ui/skeleton";

// Shaped like the auth screens: a navy cover over a white form sheet on a
// phone, two panels from 1024 px (docs/design/redesign/, loading). Each screen
// has its own step count, so /activate does not show a second empty field.
export function AuthLoading({
  fields,
  mobileText = false,
  hint = false,
}: {
  fields: 1 | 2;
  mobileText?: boolean;
  hint?: boolean;
}) {
  return (
    <main className="flex min-h-dvh flex-col bg-primary lg:grid lg:grid-cols-2 lg:bg-background">
      <section className="relative flex flex-1 flex-col items-center justify-center gap-4 overflow-hidden bg-primary px-6 py-10 lg:items-stretch lg:justify-between lg:p-12">
        <div className="flex flex-col items-center gap-3 lg:flex-row">
          <Skeleton className="size-14 rounded-2xl bg-background/20" />
          <div className="grid gap-2">
            <Skeleton className="h-6 w-32 bg-background/20" />
            <Skeleton className="h-4 w-24 bg-background/20" />
          </div>
        </div>
        {mobileText ? (
          <div className="flex flex-col items-center gap-2 lg:hidden">
            <Skeleton className="h-6 w-28 bg-background/20" />
            <Skeleton className="h-4 w-56 bg-background/20" />
          </div>
        ) : null}
        <div className="hidden flex-col gap-3 lg:flex">
          <Skeleton className="h-10 w-80 bg-background/20" />
          <Skeleton className="h-10 w-64 bg-background/20" />
          <Skeleton className="h-4 w-72 bg-background/20" />
        </div>
      </section>

      <section className="flex flex-col rounded-t-[28px] bg-background px-6 pt-7 pb-10 lg:items-center lg:justify-center lg:rounded-none lg:p-12">
        <div role="status" className="grid w-full gap-5 lg:max-w-[400px]">
          <span className="sr-only">Chargement…</span>
          <Skeleton className="h-7 w-40" />
          <div className="grid gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-[52px] w-full" />
          </div>
          {fields === 2 ? (
            <div className="grid gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-[52px] w-full" />
            </div>
          ) : null}
          <Skeleton className="h-[54px] w-full" />
          {hint ? <Skeleton className="h-4 w-3/4" /> : null}
        </div>
      </section>
    </main>
  );
}
