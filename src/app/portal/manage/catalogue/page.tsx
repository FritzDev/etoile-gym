import { PlusIcon } from "lucide-react";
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
import { requireAccess } from "@/lib/auth/session";
import {
  hasActiveModelFilters,
  parseModelFilters,
  readArchivedModelsPages,
} from "@/lib/catalogue/catalogue";
import { readCataloguePages } from "@/lib/catalogue/catalogue-browse";
import { categories, categoryLabels } from "@/lib/catalogue/costume-labels";
import { db } from "@/lib/core/db";
import { parsePageNumber } from "@/lib/core/pagination";
import { ActiveModelList, ArchivedModelList } from "./catalogue-model-list";

export const metadata: Metadata = { title: "Catalogue" };

export default function CataloguePage({
  searchParams,
}: PageProps<"/portal/manage/catalogue">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Catalogue searchParams={searchParams} />
    </Suspense>
  );
}

async function Catalogue({
  searchParams,
}: {
  searchParams: PageProps<"/portal/manage/catalogue">["searchParams"];
}) {
  await requireAccess("ADMIN");
  const params = (await searchParams) ?? {};
  const filters = parseModelFilters(params);
  const pageNumber = parsePageNumber(params.p);
  const archivedPageNumber = parsePageNumber(params.pa);
  const activeFilters = hasActiveModelFilters(filters);
  const [active, archived] = await Promise.all([
    readCataloguePages(
      db,
      {
        search: filters.search,
        category: filters.category,
        size: null,
        color: null,
        availability: "all",
      },
      pageNumber,
    ),
    readArchivedModelsPages(db, filters, archivedPageNumber),
  ]);
  const listKey = crypto.randomUUID();

  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Catalogue
          </h1>
          <CardDescription>
            Les costumes du gala, leurs tailles et leur stock.
          </CardDescription>
        </CardHeader>
      </Card>

      <Card size="sm">
        <CardContent className="grid gap-3">
          <Link
            href="/portal/manage/catalogue/new"
            className={buttonVariants({ className: "h-11 w-full" })}
          >
            <PlusIcon aria-hidden="true" />
            Ajouter un costume
          </Link>
          <ListFilterForm
            key={JSON.stringify(filters)}
            action="/portal/manage/catalogue"
            search={filters.search}
            searchPlaceholder="Nom du costume"
            selects={[
              {
                name: "category",
                label: "Catégorie",
                value: filters.category ?? "",
                options: [
                  { value: "", label: "Toutes" },
                  ...categories.map((category) => ({
                    value: category,
                    label: categoryLabels[category],
                  })),
                ],
              },
            ]}
            active={activeFilters}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold text-primary">
            Costumes actifs
          </h2>
        </CardHeader>
        <CardContent className="grid gap-3">
          {active.items.length === 0 ? (
            <p className="text-muted-foreground">
              {activeFilters
                ? "Aucun costume ne correspond à cette recherche."
                : "Aucun costume pour l’instant."}
            </p>
          ) : (
            <ActiveModelList
              key={listKey}
              initialItems={active.items}
              initialNextCursor={active.nextCursor}
              loadedPages={active.pages}
              archivedPages={archived.pages}
              filters={filters}
            />
          )}
        </CardContent>
      </Card>

      {archived.items.length > 0 ? (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold text-primary">
              Costumes archivés
            </h2>
          </CardHeader>
          <CardContent className="grid gap-3">
            <ArchivedModelList
              key={`archived-${listKey}`}
              initialItems={archived.items}
              initialNextCursor={archived.nextCursor}
              loadedPages={archived.pages}
              activePages={active.pages}
              filters={filters}
            />
          </CardContent>
        </Card>
      ) : null}

      {activeFilters &&
      active.items.length === 0 &&
      archived.items.length === 0 ? (
        <p className="text-center">
          <Link href="/portal/manage/catalogue" className="underline">
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}
