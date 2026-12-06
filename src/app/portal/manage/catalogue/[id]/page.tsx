import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ColourSwatch } from "@/components/colour-swatch";
import { Hint } from "@/components/hint";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { Section } from "@/components/section";
import { Card, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import {
  findModel,
  nextVariantSortOrder,
  parseVariantState,
} from "@/lib/catalogue/catalogue";
import { costumeModelIdSchema } from "@/lib/catalogue/catalogue-schemas";
import { sortColours } from "@/lib/catalogue/colors";
import { listActiveColours } from "@/lib/catalogue/colour-list";
import { categoryLabels } from "@/lib/catalogue/costume-labels";
import { db } from "@/lib/core/db";
import { safeListHref } from "@/lib/core/list-url";
import { AddVariantForm } from "./add-variant-form";
import { EditModelForm } from "./edit-model-form";
import { ModelArchiveButton } from "./model-archive-button";
import { ModelPhotoForm } from "./photo-form";
import { VariantCard } from "./variant-card";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Costume" };

export default function ModelPage({
  params,
  searchParams,
}: PageProps<"/portal/manage/catalogue/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Model params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Model({
  params,
  searchParams,
}: Pick<
  PageProps<"/portal/manage/catalogue/[id]">,
  "params" | "searchParams"
>) {
  await requireAccess("ADMIN");
  const id = costumeModelIdSchema.safeParse((await params).id);
  const search = (await searchParams) ?? {};
  const variantState = parseVariantState(search.state);
  const model = id.success ? await findModel(db, id.data, variantState) : null;
  if (!model) {
    notFound();
  }
  const fromParam = typeof search.from === "string" ? search.from : undefined;
  const from = safeListHref(fromParam, "/portal/manage/catalogue");
  // The forms offer active colours only; a deactivated colour already on the
  // model stays offered so it can be kept or removed, never newly added.
  const [activeColours, nextSortOrder] = await Promise.all([
    listActiveColours(db),
    nextVariantSortOrder(db, model.id),
  ]);
  const modelColours = sortColours([
    ...activeColours,
    ...model.colours.filter(({ active }) => !active),
  ]);
  // The model's colours, deactivated ones included: the edit form starts
  // ticked on them, and an option marked « (désactivée) » can be unticked.
  const defaultColors = model.colours;

  return (
    <div className="grid gap-3">
      <BackLink href={from} label="Catalogue" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold break-words text-primary">
            {model.name}
          </h1>
          <p className="text-muted-foreground">
            {categoryLabels[model.category]}
            {model.archived ? " · Archivé" : null}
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
        </CardHeader>
      </Card>

      <Section title="Informations">
        <EditModelForm
          costumeModelId={model.id}
          name={model.name}
          category={model.category}
          defaultColors={defaultColors}
          colours={modelColours}
        />
      </Section>

      <Section title="Photo">
        <ModelPhotoForm
          costumeModelId={model.id}
          photoKey={model.photoKey}
          name={model.name}
        />
      </Section>

      <Section title="Tailles">
        <ListFilterForm
          key={variantState}
          action={`/portal/manage/catalogue/${model.id}`}
          search=""
          showSearch={false}
          preserve={{ from: fromParam }}
          selects={[
            {
              name: "state",
              label: "Statut",
              value: variantState === "active" ? "" : variantState,
              options: [
                { value: "", label: "Actives" },
                { value: "archived", label: "Archivées" },
                { value: "all", label: "Toutes" },
              ],
            },
          ]}
          active={variantState !== "active"}
        />
        {model.variants.length > 0 ? (
          <ul className="grid gap-2">
            {model.variants.map((variant) => (
              <VariantCard key={variant.id} variant={variant} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            {variantState === "active"
              ? "Aucune taille pour l’instant."
              : "Aucune taille ne correspond à ce statut."}
          </p>
        )}
        {model.archived ? (
          <Hint tone="warning">
            Restaurez le costume pour ajouter une taille.
          </Hint>
        ) : (
          <AddVariantForm
            costumeModelId={model.id}
            nextSortOrder={nextSortOrder}
          />
        )}
      </Section>

      <Section title="Archivage">
        <ModelArchiveButton
          costumeModelId={model.id}
          archived={model.archived}
        />
      </Section>
    </div>
  );
}
