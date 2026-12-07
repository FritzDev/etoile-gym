"use client";

import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useTransition } from "react";
import type { Role } from "@/generated/prisma/enums";
import type {
  AccountFilters,
  AccountStateFilter,
} from "@/lib/accounts/accounts";

const base = "/portal/manage/accounts";

type Choice = {
  label: string;
  role: Role | null;
  state: AccountStateFilter;
};

// One choice per line on a phone, as the board draws them. The state is part
// of the choice so a single tap says which accounts are wanted.
const phoneChoices: Choice[] = [
  { label: "Tous", role: null, state: "active" },
  { label: "Coachs", role: "COACH", state: "active" },
  { label: "Gestionnaires", role: "ADMIN", state: "active" },
  { label: "Désactivés", role: null, state: "deactivated" },
];

function hrefFor(filters: AccountFilters, choice: Choice) {
  const params = new URLSearchParams();
  if (filters.search !== "") {
    params.set("q", filters.search);
  }
  if (choice.role !== null) {
    params.set("role", choice.role);
  }
  if (choice.state !== "active") {
    params.set("state", choice.state);
  }
  const search = params.toString();
  return search === "" ? base : `${base}?${search}`;
}

// The search goes to the list itself, and Enter submits it; a filter is kept in
// the address so a reload or a back link rebuilds the same list
// (docs/DECISIONS.md, 044 and 048). The phone shows choices, the computer the
// same choices as selects (docs/design/redesign/mock/Accounts.dc.html).
export function AccountFiltersForm({
  variant,
  filters,
}: {
  variant: "phone" | "desktop";
  filters: AccountFilters;
}) {
  const router = useRouter();
  const id = useId();
  const [isPending, startTransition] = useTransition();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    const term = String(data.get("q") ?? "").trim();
    if (term !== "") {
      params.set("q", term);
    }
    const role = String(data.get("role") ?? "");
    if (role !== "") {
      params.set("role", role);
    }
    const state = String(data.get("state") ?? "");
    if (state !== "") {
      params.set("state", state);
    }
    const search = params.toString();
    const href = search === "" ? base : `${base}?${search}`;
    // The list adds `p` itself: applying filters starts again at the first page,
    // and applying the same ones asks for a fresh read (lessons learned, L36).
    const current = new URL(window.location.href);
    current.searchParams.delete("p");
    const same = `${current.pathname}${current.search}` === href;
    startTransition(() => {
      router.replace(href);
      if (same) {
        router.refresh();
      }
    });
  }

  const searchField = (
    <div
      className={cn(
        "flex items-center gap-1 rounded-[14px] border border-border bg-card pr-3",
        variant === "phone" ? "h-12 px-1" : "h-11 min-w-52 flex-1 px-1.5",
      )}
    >
      <SearchIcon
        aria-hidden="true"
        className="ml-2 size-[18px] shrink-0 text-muted-foreground"
      />
      <input
        id={`${id}q`}
        name="q"
        type="search"
        defaultValue={filters.search}
        placeholder="Nom ou adresse e-mail"
        autoComplete="off"
        enterKeyHint="search"
        aria-label={variant === "phone" ? "Rechercher un compte" : "Rechercher"}
        disabled={isPending}
        className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm"
      />
    </div>
  );

  if (variant === "phone") {
    return (
      <div className="grid gap-3">
        <form
          action={base}
          method="get"
          onSubmit={apply}
          aria-busy={isPending}
          className={cn("transition-opacity", isPending && "opacity-60")}
        >
          {searchField}
          {/* The choices below are links: the search keeps them when it submits. */}
          {filters.role ? (
            <input type="hidden" name="role" value={filters.role} />
          ) : null}
          {filters.state !== "active" ? (
            <input type="hidden" name="state" value={filters.state} />
          ) : null}
        </form>
        <nav
          aria-label="Filtres des comptes"
          className="flex gap-1.5 overflow-x-auto"
        >
          {phoneChoices.map((choice) => {
            const active =
              filters.role === choice.role && filters.state === choice.state;
            return (
              <Link
                key={choice.label}
                href={hrefFor(filters, choice)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 shrink-0 items-center rounded-full border px-2.5 text-xs",
                  active
                    ? "border-primary bg-primary font-semibold text-primary-foreground"
                    : "border-border bg-card font-medium text-primary hover:bg-muted",
                )}
              >
                {choice.label}
              </Link>
            );
          })}
        </nav>
      </div>
    );
  }

  return (
    <form
      action={base}
      method="get"
      onSubmit={apply}
      aria-busy={isPending}
      className={cn(
        "flex flex-wrap items-center gap-3 p-4 transition-opacity",
        isPending && "opacity-60",
      )}
    >
      {searchField}
      <label htmlFor={`${id}role`} className="sr-only">
        Rôle
      </label>
      <select
        id={`${id}role`}
        name="role"
        defaultValue={filters.role ?? ""}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        disabled={isPending}
        className="h-11 rounded-[10px] border border-border bg-card px-2.5 text-[13px] font-medium text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <option value="">Tous les rôles</option>
        <option value="ADMIN">Gestionnaire</option>
        <option value="COACH">Coach</option>
      </select>
      <label htmlFor={`${id}state`} className="sr-only">
        Statut
      </label>
      <select
        id={`${id}state`}
        name="state"
        defaultValue={filters.state === "active" ? "" : filters.state}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        disabled={isPending}
        className="h-11 rounded-[10px] border border-border bg-card px-2.5 text-[13px] font-medium text-primary outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <option value="">Actifs</option>
        <option value="deactivated">Désactivés</option>
        <option value="all">Tous</option>
      </select>
    </form>
  );
}
