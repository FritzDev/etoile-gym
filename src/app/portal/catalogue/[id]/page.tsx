import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ColourSwatch } from "@/components/colour-swatch";
import { ModelPhoto } from "@/components/model-photo";
import { StatusBadge } from "@/components/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import {
  headerColours,
  readCatalogueModel,
} from "@/lib/catalogue/catalogue-browse";
import { articleModelIdSchema } from "@/lib/catalogue/catalogue-schemas";
import { availableCountLabel } from "@/lib/catalogue/messages";
import { stockTone } from "@/lib/catalogue/stock-tone";
import { db } from "@/lib/core/db";
import { safeCatalogueHref } from "../catalogue-url";
import { ArticleOrder } from "./article-order";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Article" };

export default function ModelPage({
  params,
  searchParams,
}: PageProps<"/portal/catalogue/[id]">) {
  return (
    <Suspense fallback={<ModelSkeleton />}>
      <Model params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Model({
  params,
  searchParams,
}: {
  params: PageProps<"/portal/catalogue/[id]">["params"];
  searchParams: PageProps<"/portal/catalogue/[id]">["searchParams"];
}) {
  const user = await requireAccess("COACH");
  const id = articleModelIdSchema.safeParse((await params).id);
  // The list the card came from, so its « Catalogue » link keeps the filters
  // and the loaded pages (docs/DECISIONS.md, 044).
  const from = safeCatalogueHref((await searchParams).from);
  const model = id.success ? await readCatalogueModel(db, id.data) : null;
  if (!model) {
    notFound();
  }
  const availableQty = model.variants.reduce(
    (total, variant) => total + variant.availableQty,
    0,
  );
  const soldOut = model.variants.length > 0 && availableQty === 0;

  return (
    <div data-wide className="grid gap-4 pb-24 lg:pb-0">
      <div className="flex items-center justify-between gap-2">
        <BackLink href={from} label="Catalogue" />
        <Link
          href="/portal/basket"
          className="flex h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Voir le panier
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-10">
        <div className="relative overflow-hidden rounded-2xl bg-secondary">
          <div className="relative aspect-[4/3] w-full lg:aspect-[5/4]">
            <ModelPhoto
              photoKey={model.photoKey}
              size="full"
              alt={`Photo de l’article ${model.name}`}
              className="size-full rounded-2xl"
            />
          </div>
        </div>

        <div className="grid min-w-0 gap-5">
          <div className="grid gap-2">
            <p className="text-sm font-medium text-muted-foreground">
              {model.category.symbol} {model.category.name}
            </p>
            <h1 className="font-heading text-2xl font-bold tracking-tight break-words text-primary lg:text-[32px]">
              {model.name}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              {headerColours(model).map((colour) => (
                <span
                  key={colour.id}
                  data-colour-chip
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 text-[13px] text-foreground"
                >
                  <ColourSwatch hex={colour.hex} className="size-2.5" />
                  {colour.name}
                </span>
              ))}
              <StatusBadge tone={stockTone(availableQty, soldOut)}>
                {soldOut ? "Épuisé" : availableCountLabel(availableQty, null)}
              </StatusBadge>
            </div>
          </div>

          <ArticleOrder
            userId={user.id}
            articleModelName={model.name}
            variants={model.variants}
            stockByColour={model.stockByColour}
            colours={model.colours}
          />
        </div>
      </div>
    </div>
  );
}

function ModelSkeleton() {
  return (
    <div data-wide className="grid gap-4" role="status">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-11 w-24 bg-secondary" />
      <div className="grid gap-5 lg:grid-cols-2 lg:gap-10">
        <Skeleton className="aspect-[4/3] w-full rounded-2xl bg-secondary" />
        <div className="grid gap-4">
          <Skeleton className="h-4 w-24 bg-secondary" />
          <Skeleton className="h-8 w-3/4 bg-secondary" />
          <Skeleton className="h-8 w-40 bg-secondary" />
          <Skeleton className="h-36 w-full bg-secondary" />
          <Skeleton className="h-14 w-full bg-secondary" />
        </div>
      </div>
    </div>
  );
}
