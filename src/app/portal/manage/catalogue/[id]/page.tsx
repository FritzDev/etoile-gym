import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Hint } from "@/components/hint";
import { ListFilterForm } from "@/components/list-filter-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { Section } from "@/components/section";
import { ManageCrumb } from "@/components/shell/manage-crumb";
import { requireAccess } from "@/lib/auth/session";
import {
  findModel,
  nextVariantSortOrder,
  parseVariantState,
} from "@/lib/catalogue/catalogue";
import { articleModelIdSchema } from "@/lib/catalogue/catalogue-schemas";
import { sortCategories } from "@/lib/catalogue/categories";
import { listActiveCategories } from "@/lib/catalogue/category-list";
import { sortColours } from "@/lib/catalogue/colors";
import { listActiveColours } from "@/lib/catalogue/colour-list";
import { readStockSizes } from "@/lib/catalogue/stock-by-colour";
import { db } from "@/lib/core/db";
import { safeListHref } from "@/lib/core/list-url";
import { AddVariantForm } from "./add-variant-form";
import { ArticleDetail } from "./article-detail";
import { EditModelForm } from "./edit-model-form";
import { ModelArchiveButton } from "./model-archive-button";
import { ModelPhotoForm } from "./photo-form";
import { StockByColourPanel } from "./stock-by-colour-panel";
import { VariantCard } from "./variant-card";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Article" };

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
  const id = articleModelIdSchema.safeParse((await params).id);
  const search = (await searchParams) ?? {};
  const variantState = parseVariantState(search.state);
  const model = id.success ? await findModel(db, id.data, variantState) : null;
  if (!model) {
    notFound();
  }
  const fromParam = typeof search.from === "string" ? search.from : undefined;
  const from = safeListHref(fromParam, "/portal/manage/catalogue");
  // The forms offer active colours and categories only; a deactivated one
  // already on the model stays offered so it can be kept or removed, never
  // newly added (docs/DECISIONS.md, 036 and 067).
  const [
    activeColours,
    activeCategories,
    nextSortOrder,
    activeVariantCount,
    stockSizes,
  ] = await Promise.all([
    listActiveColours(db),
    listActiveCategories(db),
    nextVariantSortOrder(db, model.id),
    db.variant.count({
      where: { articleModelId: model.id, archivedAt: null },
    }),
    readStockSizes(db, model.id),
  ]);
  // The colours a variant of this article can newly take: the article's own
  // active ones. A deactivated colour stays on the variants that have it.
  const variantColours = model.colours.filter(({ active }) => active);
  const modelColours = sortColours([
    ...activeColours,
    ...model.colours.filter(({ active }) => !active),
  ]);
  // The model's category, deactivated ones included: the edit form starts
  // ticked on it, and an option marked « (désactivée) » can be kept or left.
  const modelCategories = sortCategories([
    ...activeCategories,
    ...(model.category.active ? [] : [model.category]),
  ]);
  // The model's colours, deactivated ones included: the edit form starts
  // ticked on them, and an option marked « (désactivée) » can be unticked.
  const defaultColors = model.colours;
  const saveFormId = `article-${model.id}`;
  const sizeLabel = `taille${activeVariantCount > 1 ? "s" : ""}`;
  const meta = [
    `${model.category.symbol} ${model.category.name}`,
    `${activeVariantCount} ${sizeLabel}`,
    model.archived ? "Archivé" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const colourSummary =
    model.colours.length > 0
      ? `Couleurs : ${model.colours.map(({ name }) => name).join(", ")}`
      : null;

  return (
    <>
      <ManageCrumb label={model.name} />
      <ArticleDetail
        articleModelId={model.id}
        name={model.name}
        meta={meta}
        colours={colourSummary}
        archived={model.archived}
        from={from}
        saveFormId={saveFormId}
        infos={
          <Section title="Informations">
            <ModelPhotoForm
              articleModelId={model.id}
              photoKey={model.photoKey}
              name={model.name}
            />
            <EditModelForm
              articleModelId={model.id}
              name={model.name}
              category={model.category.id}
              defaultColors={defaultColors}
              categories={modelCategories}
              colours={modelColours}
              formId={saveFormId}
              showSubmit={false}
            />
          </Section>
        }
        tailles={
          <Section title="Tailles et stock">
            <StockByColourPanel
              articleModelId={model.id}
              stockByColour={model.stockByColour}
              archived={model.archived}
              colours={variantColours}
              sizes={stockSizes}
            />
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
                Restaurez l’article pour ajouter une taille.
              </Hint>
            ) : (
              <AddVariantForm
                articleModelId={model.id}
                nextSortOrder={nextSortOrder}
                colours={model.stockByColour ? variantColours : undefined}
              />
            )}
          </Section>
        }
        archivage={
          <ModelArchiveButton
            articleModelId={model.id}
            name={model.name}
            archived={model.archived}
          />
        }
      />
    </>
  );
}
