import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Skeleton } from "@/components/ui/skeleton";
import {
  hasActiveAccountFilters,
  parseAccountFilters,
  readAccountsPages,
} from "@/lib/accounts/accounts";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { AccountFiltersForm } from "./account-filters";
import { AccountsList } from "./accounts-list";

export const metadata: Metadata = { title: "Comptes" };

export default function AccountsPage({
  searchParams,
}: PageProps<"/portal/manage/accounts">) {
  return (
    <div className="grid gap-4">
      <header className="flex items-start gap-3">
        <span className="lg:hidden">
          <RoundBackLink href="/portal/manage" label="Gestion" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
            Comptes
          </h1>
          <p className="hidden text-sm text-muted-foreground lg:block">
            Les gestionnaires et les coaches, et l’état de leur accès.
          </p>
        </div>
        <Link
          href="/portal/manage/accounts/new"
          aria-label="Ajouter un compte"
          className="fixed right-5 bottom-24 z-30 flex h-14 items-center gap-2 rounded-[18px] bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-lg hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:static lg:h-11 lg:rounded-xl lg:px-4 lg:text-sm lg:shadow-none"
        >
          <PlusIcon aria-hidden="true" className="size-5 lg:size-4" />
          <span className="lg:hidden">Compte</span>
          <span className="hidden lg:inline">Ajouter un compte</span>
        </Link>
      </header>

      <Suspense fallback={<AccountsSkeleton />}>
        <Accounts searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Accounts({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/accounts">["searchParams"];
}) {
  const user = await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseAccountFilters(params);
  const pageCount = parsePageNumber(params.p);
  const page = await readAccountsPages(db, filters, pageCount);
  const active = hasActiveAccountFilters(filters);
  // The list belongs to this render: a fresh read mounts a new one.
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-4">
      <div className="lg:hidden">
        <AccountFiltersForm variant="phone" filters={filters} />
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="hidden border-b border-border lg:block">
          <AccountFiltersForm variant="desktop" filters={filters} />
        </div>
        {page.items.length === 0 ? (
          <EmptyState active={active} />
        ) : (
          <AccountsList
            key={listKey}
            initialItems={page.items}
            initialNextCursor={page.nextCursor}
            loadedPages={page.pages}
            filters={filters}
            currentUserId={user.id}
          />
        )}
      </div>
    </div>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <div className="grid gap-2 p-6 text-center">
      <p className="font-medium">
        {active
          ? "Aucun compte ne correspond à cette recherche."
          : "Aucun compte pour l’instant."}
      </p>
      {active ? (
        <p>
          <Link
            href="/portal/manage/accounts"
            className="inline-flex min-h-11 items-center underline"
          >
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function AccountsSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-busy="true">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-12 w-full rounded-[14px] bg-secondary lg:h-11" />
      <div className="flex gap-2">
        {["one", "two", "three", "four"].map((key) => (
          <Skeleton
            key={key}
            className="h-11 w-20 shrink-0 rounded-full bg-secondary"
          />
        ))}
      </div>
      <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border">
        {["one", "two", "three", "four"].map((key) => (
          <div
            key={key}
            className="flex items-center gap-3 bg-card px-4 py-3.5"
          >
            <Skeleton className="size-10 shrink-0 rounded-full bg-secondary" />
            <div className="grid min-w-0 flex-1 gap-2">
              <Skeleton className="h-3.5 w-1/2 rounded-md bg-secondary" />
              <Skeleton className="h-3 w-2/3 rounded-md bg-muted" />
            </div>
            <Skeleton className="h-6 w-20 shrink-0 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
