"use client";

import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useTransition } from "react";
import type { ReservationStatus } from "@/generated/prisma/enums";
import { listHref } from "@/lib/core/list-url";
import type {
  AdminReservationFilters,
  AdminReservationStatusCounts,
} from "@/lib/reservations/admin-reservations";

const base = "/portal/manage/reservations";

// The screen opens on what is still to give, as the server's filter parser
// does (src/lib/reservations/admin-reservations.ts). Kept as a literal here so
// this client module imports no server engine and its database client
// (docs/lessons-learned.md, L41).
const defaultStatus: ReservationStatus = "RESERVED";

const selectClass =
  "h-11 w-full rounded-[12px] border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 lg:w-56";

// The words of the board's chips: a status said as what it waits for, with its
// count. The row's badge still names the status itself
// (docs/GLOSSARY.md, life cycle).
const statusChips: { status: ReservationStatus; label: string }[] = [
  { status: "RESERVED", label: "À remettre" },
  { status: "CHECKED_OUT", label: "Sorties" },
  { status: "RETURNED", label: "Rendues" },
  { status: "CANCELLED", label: "Annulées" },
];

// The list's status chips and its search, in the address like every other
// filter (docs/DECISIONS.md, 044 and 048). The default status leaves the
// address out, so the screen opens on one address, not two
// (docs/lessons-learned.md, L43).
export function ReservationFilters({
  filters,
  teams,
  counts,
}: {
  filters: AdminReservationFilters;
  teams: { id: string; name: string }[];
  counts: AdminReservationStatusCounts;
}) {
  const router = useRouter();
  const id = useId();
  // The previous screen stays until the new one is ready: dim the form and
  // refuse input meanwhile, or a second change would read the stale fields.
  const [isPending, startTransition] = useTransition();
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const filtered = filters.search !== "" || filters.teamId !== null;

  const href = (status: ReservationStatus | null) =>
    listHref(base, {
      q: filters.search || undefined,
      team: filters.teamId ?? undefined,
      status:
        status === null ? "all" : status === defaultStatus ? undefined : status,
    });
  // What applying the search or the team must keep: the chosen status chip.
  const keptStatus =
    filters.status === null
      ? "all"
      : filters.status === defaultStatus
        ? undefined
        : filters.status;
  const clearLink =
    keptStatus === undefined
      ? base
      : `${base}?status=${encodeURIComponent(keptStatus)}`;

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    const term = String(data.get("q") ?? "").trim();
    if (term !== "") {
      params.set("q", term);
    }
    const team = String(data.get("team") ?? "");
    if (team !== "") {
      params.set("team", team);
    }
    if (keptStatus !== undefined) {
      params.set("status", keptStatus);
    }
    const search = params.toString();
    const next = search === "" ? base : `${base}?${search}`;
    // The list adds `p` to the address itself. Applying the same filters must
    // read the first page again, not stay on a route the router knows.
    const current = new URL(window.location.href);
    current.searchParams.delete("p");
    const same = `${current.pathname}${current.search}` === next;
    startTransition(() => {
      router.replace(next);
      if (same) {
        router.refresh();
      }
    });
  }

  // A select sends its form as soon as it changes: one tap, not two.
  function applyOnChange(event: { currentTarget: HTMLSelectElement }) {
    event.currentTarget.form?.requestSubmit();
  }

  const chip = (
    status: ReservationStatus | null,
    label: string,
    count: number,
    extra = "",
  ) => {
    const current = filters.status === status;
    const countWord = `réservation${count > 1 ? "s" : ""}`;
    return (
      <Link
        key={status ?? "all"}
        href={href(status)}
        aria-current={current ? "page" : undefined}
        aria-label={`${label}, ${count} ${countWord}`}
        className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm ${
          current
            ? "border-primary bg-primary font-semibold text-primary-foreground"
            : "border-border bg-card font-medium text-primary hover:bg-muted"
        } ${extra}`}
      >
        <span>{label}</span>
        <span aria-hidden="true">·</span>
        <span aria-hidden="true">{count}</span>
      </Link>
    );
  };

  return (
    <div className="grid gap-3">
      <div className="grid min-w-0 gap-3">
        <div className="rounded-2xl border border-border bg-card p-3 lg:order-2 lg:flex-1">
          <form
            key={JSON.stringify(filters)}
            id={`${id}form`}
            action={base}
            method="get"
            onSubmit={apply}
            aria-busy={isPending}
            className={`grid gap-2 transition-opacity lg:flex lg:items-center ${
              isPending ? "opacity-60" : ""
            }`}
          >
            <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-[12px] border border-input bg-background px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
              {keptStatus === undefined ? null : (
                <input type="hidden" name="status" value={keptStatus} />
              )}
              <SearchIcon
                aria-hidden="true"
                className="size-[18px] shrink-0 text-muted-foreground"
              />
              <input
                id={`${id}q`}
                name="q"
                type="search"
                aria-label="Rechercher"
                defaultValue={filters.search}
                placeholder="Coach, équipe ou costume"
                autoComplete="off"
                enterKeyHint="search"
                disabled={isPending}
                className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
              <button
                type="submit"
                aria-label="Rechercher"
                disabled={isPending}
                className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-primary hover:bg-muted disabled:opacity-50"
              >
                <SearchIcon aria-hidden="true" className="size-5" />
              </button>
            </div>

            <select
              id={`${id}team`}
              name="team"
              aria-label="Équipe"
              defaultValue={filters.teamId ?? ""}
              onChange={applyOnChange}
              disabled={isPending}
              className={selectClass}
            >
              <option value="">Toutes les équipes</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>

            {filtered ? (
              <Link
                href={clearLink}
                replace
                className="inline-flex min-h-11 items-center px-2 text-sm text-primary underline"
              >
                Tout effacer
              </Link>
            ) : null}
          </form>
        </div>

        <nav
          aria-label="Statut des réservations"
          className="flex w-full min-w-0 gap-2 overflow-x-auto pb-1 lg:order-1 lg:flex-wrap lg:overflow-visible"
        >
          {/* A phone has one chip per status and no « Toutes » unless it is
              the chosen one; a computer keeps the board's whole list
              (docs/design/redesign/README.md). */}
          {filters.status === null ? (
            chip(null, "Toutes", total)
          ) : (
            <span className="hidden lg:contents">
              {chip(null, "Toutes", total)}
            </span>
          )}
          {statusChips.map(({ status, label }) =>
            chip(status, label, counts[status]),
          )}
        </nav>
      </div>
    </div>
  );
}
