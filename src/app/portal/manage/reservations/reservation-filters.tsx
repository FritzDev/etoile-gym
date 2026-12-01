"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useId, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { reservationStatusSchema } from "@/lib/reservations/admin-reservation-schemas";
import type { AdminReservationFilters } from "@/lib/reservations/admin-reservations";
import { reservationStatusLabels } from "@/lib/reservations/messages";

const base = "/portal/manage/reservations";
const statuses = reservationStatusSchema.options;
const selectClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

// The filters live in the address, so an admin can keep or share a selection,
// and the page re-reads the reservations each time the address changes.
export function AdminReservationFilterForm({
  filters,
  active,
}: {
  filters: AdminReservationFilters;
  active: boolean;
}) {
  const router = useRouter();
  const id = useId();
  // The previous screen stays until the new one is ready: dim the form and
  // refuse input meanwhile, or a second change would read the stale fields.
  const [isPending, startTransition] = useTransition();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = new URLSearchParams();

    const search = String(data.get("q") ?? "").trim();
    if (search !== "") params.set("q", search);
    const status = String(data.get("status") ?? "");
    // The screen opens on RESERVED: every other choice is said in the address.
    if (status === "all") params.set("status", "all");
    else if (status !== "" && status !== "RESERVED")
      params.set("status", status);

    const query = params.toString();
    startTransition(() => {
      router.replace(query === "" ? base : `${base}?${query}`);
    });
  }

  // A select sends its form as soon as it changes: one tap, not two.
  function applyOnChange(event: ChangeEvent<HTMLSelectElement>) {
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <form
      action={base}
      method="get"
      onSubmit={apply}
      aria-busy={isPending}
      className={cn("grid gap-3 transition-opacity", isPending && "opacity-60")}
    >
      <div className="grid gap-2">
        <Label htmlFor={`${id}q`}>Rechercher</Label>
        <Input
          id={`${id}q`}
          name="q"
          type="search"
          defaultValue={filters.search}
          placeholder="Coach, équipe ou costume"
          autoComplete="off"
          enterKeyHint="search"
          disabled={isPending}
          className="h-11"
        />
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${id}status`}>Statut</Label>
        <select
          id={`${id}status`}
          name="status"
          defaultValue={filters.status ?? "all"}
          onChange={applyOnChange}
          disabled={isPending}
          className={selectClass}
        >
          <option value="all">Tous les statuts</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {reservationStatusLabels[status]}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={isPending} className="h-11 flex-1">
          Rechercher
        </Button>
        {active ? (
          <Link
            href={base}
            replace
            className="inline-flex h-11 items-center px-2 text-sm text-primary underline"
          >
            Tout effacer
          </Link>
        ) : null}
      </div>
    </form>
  );
}
