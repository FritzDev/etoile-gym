import { cn } from "cn";
import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StatusBadge } from "@/components/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import {
  type CatalogueListing,
  catalogueColors,
  groupCatalogueSizes,
  hasActiveFilters,
  listCatalogueModels,
  parseCatalogueFilters,
  readCatalogueModels,
  resolveCatalogueColor,
  resolveCatalogueSize,
} from "@/lib/catalogue/catalogue-browse";
import type { ColourOption } from "@/lib/catalogue/colors";
import { categoryLabels } from "@/lib/catalogue/costume-labels";
import { availableCountLabel } from "@/lib/catalogue/messages";
import { db } from "@/lib/core/db";
import { BookingWindowNotice } from "../booking-window-notice";
import { CatalogueFilterForm } from "./catalogue-filters";
import { ModelPhoto } from "./model-photo";

export const metadata: Metadata = { title: "Catalogue" };

export default function CataloguePage({
  searchParams,
}: PageProps<"/portal/catalogue">) {
  return (
    <div className="grid gap-3">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Catalogue
          </h1>
          <CardDescription>
            Les costumes du gala et ce qu’il en reste.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<CatalogueSkeleton />}>
        <Catalogue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalogue({
  searchParams,
}: {
  searchParams: PageProps<"/portal/catalogue">["searchParams"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // booking notice below, which reads the database too.
  await requireAccess("COACH");
  const parsed = parseCatalogueFilters((await searchParams) ?? {});
  // Read at request time, never from a cache: a coach sees the stock as it is
  // when the screen opens (docs/DECISIONS.md, 021).
  const models = await readCatalogueModels(db);
  const sizes = groupCatalogueSizes(models);
  const colours = catalogueColors(models);
  // Show the catalogue's own values in the selects, and ignore a size or a
  // colour that no active variant offers: the list and the selects must agree.
  const resolvedSize = resolveCatalogueSize(sizes, parsed.size);
  const resolvedColour = resolveCatalogueColor(colours, parsed.color);
  const filters = {
    ...parsed,
    size: resolvedSize?.value ?? null,
    color: resolvedColour?.id ?? null,
  };
  const listing = listCatalogueModels(models, filters);
  const active = hasActiveFilters(filters);

  return (
    <>
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <BookingWindowNotice />
      </Suspense>

      <Card size="sm">
        <CardContent>
          <CatalogueFilterForm
            key={JSON.stringify(filters)}
            filters={filters}
            sizes={sizes}
            colours={colours}
            active={active}
          />
        </CardContent>
      </Card>

      {listing.length === 0 ? (
        <EmptyState active={active} />
      ) : (
        <>
          <p className="px-1 text-sm text-muted-foreground">
            {listing.length} costume{listing.length > 1 ? "s" : ""}
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {listing.map((model) => (
              <ModelCard
                key={model.id}
                model={model}
                size={resolvedSize?.label ?? null}
                colour={resolvedColour}
              />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function ModelCard({
  model,
  size,
  colour,
}: {
  model: CatalogueListing;
  size: string | null;
  colour: ColourOption | null;
}) {
  return (
    <li>
      <Link
        href={`/portal/catalogue/${model.id}`}
        data-sold-out={model.soldOut ? "true" : undefined}
        className={cn(
          "flex gap-3 rounded-xl border bg-card p-3 hover:bg-muted",
          model.soldOut && "bg-muted/40",
        )}
      >
        <ModelPhoto
          className={cn("size-20 shrink-0", model.soldOut && "opacity-60")}
        />
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          <span className="font-heading text-base font-semibold break-words">
            {model.name}
          </span>
          <span className="text-sm text-muted-foreground">
            {categoryLabels[model.category]}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {model.soldOut ? (
              <StatusBadge tone="danger" className="px-2 text-xs">
                Épuisé
              </StatusBadge>
            ) : null}
            <span
              className={cn(
                "text-sm",
                model.soldOut ? "text-muted-foreground" : "font-medium",
              )}
            >
              {availableCountLabel(
                model.availableQty,
                size,
                colour?.name ?? null,
              )}
            </span>
          </span>
        </span>
        <ChevronRightIcon
          aria-hidden="true"
          className="size-5 shrink-0 self-center text-muted-foreground"
        />
      </Link>
    </li>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <Card>
      <CardContent className="grid gap-2 text-center">
        <p className="font-medium">
          {active
            ? "Aucun costume ne correspond à ces filtres."
            : "Le catalogue est vide pour l’instant."}
        </p>
        {active ? (
          <>
            <p className="text-sm text-muted-foreground">
              Modifiez la recherche ou les filtres.
            </p>
            <p>
              <Link href="/portal/catalogue" className="underline">
                Tout effacer
              </Link>
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function CatalogueSkeleton() {
  return (
    <div className="grid gap-3" role="status">
      <span className="sr-only">Chargement…</span>
      <Card size="sm">
        <CardContent className="grid gap-2">
          <Skeleton className="h-11 w-full bg-secondary" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-11 w-full bg-secondary" />
            <Skeleton className="h-11 w-full bg-secondary" />
          </div>
          <Skeleton className="h-11 w-full bg-secondary" />
          <Skeleton className="h-11 w-full bg-secondary" />
        </CardContent>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        {["one", "two", "three", "four"].map((key) => (
          <Skeleton key={key} className="h-24 w-full bg-secondary" />
        ))}
      </div>
    </div>
  );
}
