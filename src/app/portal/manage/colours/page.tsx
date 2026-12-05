import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import {
  hasActiveColourFilters,
  nextColourSortOrder,
  parseColourFilters,
  readColoursPages,
} from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { ColoursScreen } from "./colours-screen";

export const metadata: Metadata = { title: "Couleurs" };

export default function ColoursPage({
  searchParams,
}: PageProps<"/portal/manage/colours">) {
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Couleurs
          </h1>
          <CardDescription>
            Les couleurs proposées dans le catalogue, avec leur nuance. Une
            couleur désactivée reste sur les costumes qui l’ont.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<PageSkeleton />}>
        <Colours searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Colours({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/colours">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // reads below, which are never cached.
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseColourFilters(params);
  const pageCount = parsePageNumber(params.p);
  const [page, nextSortOrder] = await Promise.all([
    readColoursPages(db, filters, pageCount),
    nextColourSortOrder(db),
  ]);
  const active = hasActiveColourFilters(filters);
  const listKey = crypto.randomUUID();

  return (
    <Card size="sm">
      <div className="grid gap-3 px-4">
        <ListFilterForm
          key={JSON.stringify(filters)}
          action="/portal/manage/colours"
          search={filters.search}
          searchPlaceholder="Nom de la couleur"
          selects={[
            {
              name: "state",
              label: "Statut",
              value: filters.state === "active" ? "" : filters.state,
              options: [
                { value: "", label: "Actives" },
                { value: "deactivated", label: "Désactivées" },
                { value: "all", label: "Toutes" },
              ],
            },
          ]}
          active={active}
        />
        <ColoursScreen
          key={listKey}
          initialItems={page.items}
          initialNextCursor={page.nextCursor}
          loadedPages={page.pages}
          filters={filters}
          nextSortOrder={nextSortOrder}
          active={active}
        />
      </div>
    </Card>
  );
}
