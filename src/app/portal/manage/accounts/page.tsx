import { UserPlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import {
  hasActiveAccountFilters,
  parseAccountFilters,
  readAccountsPages,
} from "@/lib/accounts/accounts";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { AccountsList } from "./accounts-list";

export const metadata: Metadata = { title: "Comptes" };

export default function AccountsPage({
  searchParams,
}: PageProps<"/portal/manage/accounts">) {
  return (
    <div className="grid gap-2">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Comptes
          </h1>
          <CardDescription>
            Les gestionnaires et les coaches, et l’état de leur accès.
          </CardDescription>
        </CardHeader>
      </Card>
      <Suspense fallback={<PageSkeleton />}>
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
    <Card>
      <CardContent className="grid gap-4">
        <Link
          href="/portal/manage/accounts/new"
          className={buttonVariants({ className: "h-11 w-full" })}
        >
          <UserPlusIcon aria-hidden="true" />
          Ajouter un compte
        </Link>

        <ListFilterForm
          key={JSON.stringify(filters)}
          action="/portal/manage/accounts"
          search={filters.search}
          searchPlaceholder="Nom ou adresse e-mail"
          selects={[
            {
              name: "role",
              label: "Rôle",
              value: filters.role ?? "",
              options: [
                { value: "", label: "Tous les rôles" },
                { value: "ADMIN", label: "Gestionnaire" },
                { value: "COACH", label: "Coach" },
              ],
            },
            {
              name: "state",
              label: "Statut",
              value: filters.state === "active" ? "" : filters.state,
              options: [
                { value: "", label: "Actifs" },
                { value: "deactivated", label: "Désactivés" },
                { value: "all", label: "Tous" },
              ],
            },
          ]}
          active={active}
        />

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
      </CardContent>
    </Card>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <div className="grid gap-2 text-center">
      <p className="font-medium">
        {active
          ? "Aucun compte ne correspond à cette recherche."
          : "Aucun compte pour l’instant."}
      </p>
      {active ? (
        <p>
          <Link href="/portal/manage/accounts" className="underline">
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}
