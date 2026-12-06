import { cn } from "cn";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ColourSwatch } from "@/components/colour-swatch";
import { Hint } from "@/components/hint";
import { ModelPhoto } from "@/components/model-photo";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAccess } from "@/lib/auth/session";
import { basketHoldsNoStockMessage } from "@/lib/basket/messages";
import {
  type CatalogueVariant,
  readCatalogueModel,
} from "@/lib/catalogue/catalogue-browse";
import { costumeModelIdSchema } from "@/lib/catalogue/catalogue-schemas";
import { categoryLabels, sizeTypeLabels } from "@/lib/catalogue/costume-labels";
import {
  availableCountLabel,
  variantQuantityLabel,
} from "@/lib/catalogue/messages";
import { db } from "@/lib/core/db";
import { safeCatalogueHref } from "../catalogue-url";
import { AddToBasket } from "./add-to-basket";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Costume" };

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
  const id = costumeModelIdSchema.safeParse((await params).id);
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

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <BackLink href={from} label="Catalogue" />
        <Link
          href="/portal/basket"
          className="flex h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Voir le panier
        </Link>
      </div>

      <Card>
        <CardContent className="flex gap-3">
          <ModelPhoto
            photoKey={model.photoKey}
            size="full"
            alt={`Photo du costume ${model.name}`}
            className="size-24 shrink-0"
          />
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
            <h1 className="font-heading text-xl font-semibold break-words text-primary">
              {model.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              {categoryLabels[model.category]}
            </p>
            {model.colours.length > 0 ? (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span>Couleurs : </span>
                {model.colours.map((colour, index) => (
                  <span
                    key={colour.id}
                    className="inline-flex items-center gap-1"
                  >
                    <ColourSwatch hex={colour.hex} />
                    {colour.name}
                    {index < model.colours.length - 1 ? ", " : null}
                  </span>
                ))}
              </p>
            ) : null}
            <p className="text-sm font-medium">
              {availableCountLabel(availableQty, null)}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold text-primary">
            Tailles
          </h2>
          <Hint>{basketHoldsNoStockMessage}</Hint>
        </CardHeader>
        <CardContent>
          {model.variants.length === 0 ? (
            <p className="text-muted-foreground">
              Aucune taille disponible pour l’instant.
            </p>
          ) : (
            <ul className="grid gap-2">
              {model.variants.map((variant) => (
                <VariantRow
                  key={variant.id}
                  variant={variant}
                  userId={user.id}
                  costumeModelName={model.name}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function VariantRow({
  variant,
  userId,
  costumeModelName,
}: {
  variant: CatalogueVariant;
  userId: string;
  costumeModelName: string;
}) {
  const soldOut = variant.availableQty === 0;

  return (
    <li
      data-sold-out={soldOut ? "true" : undefined}
      className={cn(
        "grid gap-3 rounded-lg border p-3",
        soldOut && "bg-muted/40",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-medium break-words">{variant.label}</span>
          <span className="block text-sm text-muted-foreground">
            {sizeTypeLabels[variant.sizeType]}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {soldOut ? (
            <StatusBadge tone="danger" className="px-2 text-xs">
              Épuisé
            </StatusBadge>
          ) : null}
          <span
            className={cn(
              "text-sm",
              soldOut ? "text-muted-foreground" : "font-medium",
            )}
          >
            {variantQuantityLabel(variant.availableQty, variant.totalQty)}
          </span>
        </span>
      </div>
      <AddToBasket
        userId={userId}
        variantId={variant.id}
        costumeModelName={costumeModelName}
        label={variant.label}
      />
    </li>
  );
}

function ModelSkeleton() {
  return (
    <div className="grid gap-3" role="status">
      <span className="sr-only">Chargement…</span>
      <Skeleton className="h-5 w-24 bg-secondary" />
      <Skeleton className="h-32 w-full bg-secondary" />
      <Skeleton className="h-48 w-full bg-secondary" />
    </div>
  );
}
