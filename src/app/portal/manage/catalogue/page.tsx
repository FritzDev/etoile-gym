import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { listModels } from "@/lib/catalogue/catalogue";
import { categoryLabels } from "@/lib/catalogue/costume-labels";
import { db } from "@/lib/core/db";

export const metadata: Metadata = { title: "Catalogue" };

export default function CataloguePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Catalogue />
    </Suspense>
  );
}

async function Catalogue() {
  await requireAccess("ADMIN");
  const models = await listModels(db);
  const active = models.filter((model) => !model.archived);
  const archived = models.filter((model) => model.archived);

  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Catalogue
          </h1>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Link
            href="/portal/manage/catalogue/new"
            className={buttonVariants({ className: "h-11 w-full" })}
          >
            <PlusIcon aria-hidden="true" />
            Ajouter un costume
          </Link>
          {active.length > 0 ? (
            <ModelList models={active} />
          ) : (
            <p className="text-muted-foreground">
              Aucun costume pour l’instant.
            </p>
          )}
        </CardContent>
      </Card>

      {archived.length > 0 ? (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold text-primary">
              Costumes archivés
            </h2>
          </CardHeader>
          <CardContent>
            <ModelList models={archived} archived />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function ModelList({
  models,
  archived = false,
}: {
  models: Awaited<ReturnType<typeof listModels>>;
  archived?: boolean;
}) {
  return (
    <ul className="grid gap-2">
      {models.map((model) => (
        <li key={model.id}>
          <Link
            href={`/portal/manage/catalogue/${model.id}`}
            className="grid gap-1 rounded-lg border p-3 hover:bg-muted"
          >
            <span className="font-medium break-words">{model.name}</span>
            <span className="text-muted-foreground">
              {categoryLabels[model.category]}
              {archived ? " · Archivé" : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
