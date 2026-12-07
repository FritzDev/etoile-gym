"use client";

import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useId,
  useState,
  useTransition,
} from "react";
import type { Role } from "@/generated/prisma/enums";
import type {
  AccountFilters,
  AccountStateFilter,
} from "@/lib/accounts/accounts";

const base = "/portal/manage/accounts";

type Choice<T> = {
  label: string;
  value: T;
};

// The phone draws the two filters the computer shows as selects, one row each,
// as the board's choices (docs/design/redesign/mock/Accounts*.dc.html). Each
// row keeps the other filter, and the list's default (active accounts) is the
// highlighted choice, so every address shows the choice that made it.
const roleChoices: Choice<Role | null>[] = [
  { label: "Tous", value: null },
  { label: "Coachs", value: "COACH" },
  { label: "Gestionnaires", value: "ADMIN" },
];

const stateChoices: Choice<AccountStateFilter>[] = [
  { label: "Actifs", value: "active" },
  { label: "Désactivés", value: "deactivated" },
  { label: "Tous", value: "all" },
];

function hrefFor(
  filters: AccountFilters,
  role: Role | null,
  state: AccountStateFilter,
) {
  const params = new URLSearchParams();
  if (filters.search !== "") {
    params.set("q", filters.search);
  }
  if (role !== null) {
    params.set("role", role);
  }
  if (state !== "active") {
    params.set("state", state);
  }
  const search = params.toString();
  return search === "" ? base : `${base}?${search}`;
}

// The search goes to the list itself, and Enter submits it; a filter is kept in
// the address so a reload or a back link rebuilds the same list
// (docs/DECISIONS.md, 044 and 048). The phone shows two rows of choices, the
// computer the same choices as selects (docs/design/redesign/mock/Accounts.dc.html).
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
  // The field shows what is typed, but follows the address: a new search, or a
  // link that drops the term (« Tout effacer », back), sets it again instead
  // of leaving a term the list no longer has (docs/lessons-learned.md, L52).
  const [term, setTerm] = useState(filters.search);

  useEffect(() => {
    setTerm(filters.search);
  }, [filters.search]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    const search = String(data.get("q") ?? "").trim();
    if (search !== "") {
      params.set("q", search);
    }
    const role = String(data.get("role") ?? "");
    if (role !== "") {
      params.set("role", role);
    }
    const state = String(data.get("state") ?? "");
    if (state !== "") {
      params.set("state", state);
    }
    const query = params.toString();
    const href = query === "" ? base : `${base}?${query}`;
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
        value={term}
        onChange={(event) => setTerm(event.currentTarget.value)}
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
        <nav aria-label="Filtres des comptes" className="grid gap-1.5">
          <ChoiceRow
            label="Rôle"
            choices={roleChoices.map((choice) => ({
              label: choice.label,
              current: filters.role === choice.value,
              href: hrefFor(filters, choice.value, filters.state),
            }))}
          />
          <ChoiceRow
            label="Statut"
            choices={stateChoices.map((choice) => ({
              label: choice.label,
              current: filters.state === choice.value,
              href: hrefFor(filters, filters.role, choice.value),
            }))}
          />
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
      {/* A select is uncontrolled so it works without JavaScript, but it must
          follow the address: its own value is the key, so a link or the back
          button that changes the filter mounts it again with the new default
          (docs/lessons-learned.md, L52). */}
      <select
        key={`role:${filters.role ?? ""}`}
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
        key={`state:${filters.state}`}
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

function ChoiceRow({
  label,
  choices,
}: {
  label: string;
  choices: { label: string; current: boolean; href: string }[];
}) {
  return (
    <fieldset className="flex gap-1.5 overflow-x-auto">
      <legend className="sr-only">{label}</legend>
      {choices.map((choice) => (
        <Link
          key={choice.label}
          href={choice.href}
          aria-current={choice.current ? "page" : undefined}
          className={cn(
            "flex min-h-11 shrink-0 items-center rounded-full border px-2.5 text-xs",
            choice.current
              ? "border-primary bg-primary font-semibold text-primary-foreground"
              : "border-border bg-card font-medium text-primary hover:bg-muted",
          )}
        >
          {choice.label}
        </Link>
      ))}
    </fieldset>
  );
}
