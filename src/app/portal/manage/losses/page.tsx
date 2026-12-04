import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import {
  hasActiveLossFilters,
  parseLossFilters,
  readLossesPages,
} from "@/lib/reservations/returns";
import { LossesList } from "./losses-list";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Manquants ou abîmés" };

export default function LossesPage({
  searchParams,
}: PageProps<"/portal/manage/losses">) {
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Manquants ou abîmés
          </h1>
          <CardDescription>
            Ce qui n’est pas revenu d’une réservation rendue, et a quitté le
            stock.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<PageSkeleton />}>
        <Losses searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Losses({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/losses">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseLossFilters(params);
  const pageCount = parsePageNumber(params.p);
  const page = await readLossesPages(db, filters, pageCount);
  const active = hasActiveLossFilters(filters);
  const listKey = crypto.randomUUID();

  return (
    <Card size="sm">
      <CardContent className="grid gap-3">
        <ListFilterForm
          key={JSON.stringify(filters)}
          action="/portal/manage/losses"
          search={filters.search}
          searchPlaceholder="Costume, équipe ou coach"
          active={active}
        />
        {page.items.length === 0 ? (
          <div className="grid gap-2 text-center">
            <p className="font-medium">
              {active
                ? "Aucun manquant ne correspond à cette recherche."
                : "Aucun costume manquant ou abîmé."}
            </p>
            {active ? (
              <p>
                <Link href="/portal/manage/losses" className="underline">
                  Tout effacer
                </Link>
              </p>
            ) : null}
          </div>
        ) : (
          <LossesList
            key={listKey}
            initialItems={page.items}
            initialNextCursor={page.nextCursor}
            loadedPages={page.pages}
            filters={filters}
          />
        )}
      </CardContent>
    </Card>
  );
}
