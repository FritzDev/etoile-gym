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
import { costumeModelIdSchema } from "@/lib/catalogue/catalogue-schemas";
import { sortCategories } from "@/lib/catalogue/categories";
import { listActiveCategories } from "@/lib/catalogue/category-list";
import { sortColours } from "@/lib/catalogue/colors";
import { listActiveColours } from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import { safeListHref } from "@/lib/core/list-url";
import { AddVariantForm } from "./add-variant-form";
import { CostumeDetail } from "./costume-detail";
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
  // The forms offer active colours and categories only; a deactivated one
  // already on the model stays offered so it can be kept or removed, never
  // newly added (docs/DECISIONS.md, 036 and 067).
  const [activeColours, activeCategories, nextSortOrder, activeVariantCount] =
    await Promise.all([
      listActiveColours(db),
      listActiveCategories(db),
      nextVariantSortOrder(db, model.id),
      db.variant.count({
        where: { costumeModelId: model.id, archivedAt: null },
      }),
    ]);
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
  const saveFormId = `costume-${model.id}`;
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
      <CostumeDetail
        costumeModelId={model.id}
        name={model.name}
        meta={meta}
        colours={colourSummary}
        archived={model.archived}
        from={from}
        saveFormId={saveFormId}
        infos={
          <Section title="Informations">
            <ModelPhotoForm
              costumeModelId={model.id}
              photoKey={model.photoKey}
              name={model.name}
            />
            <EditModelForm
              costumeModelId={model.id}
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
        }
        archivage={
          <ModelArchiveButton
            costumeModelId={model.id}
            name={model.name}
            archived={model.archived}
          />
        }
      />
    </>
  );
}
