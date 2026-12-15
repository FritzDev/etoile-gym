import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { ManageCrumb } from "@/components/shell/manage-crumb";
import { requireAccess } from "@/lib/auth/session";
import { categoryIdSchema } from "@/lib/catalogue/category-schemas";
import { db } from "@/lib/core/db";
import { EditCategoryForm } from "./edit-category-form";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Catégorie" };

export default function CategoryPage({
  params,
}: PageProps<"/portal/manage/categories/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Category params={params} />
    </Suspense>
  );
}

async function Category({
  params,
}: {
  params: PageProps<"/portal/manage/categories/[id]">["params"];
}) {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const id = categoryIdSchema.safeParse((await params).id);
  const category = id.success
    ? await db.costumeCategory.findUnique({
        where: { id: id.data },
        select: {
          id: true,
          name: true,
          symbol: true,
          deactivatedAt: true,
          _count: { select: { models: true } },
        },
      })
    : null;
  if (!category) {
    notFound();
  }
  const modelCount = category._count.models;
  const detail =
    modelCount === 0
      ? "Aucun costume dans cette catégorie."
      : `${modelCount} costume${modelCount > 1 ? "s" : ""} dans cette catégorie.`;

  return (
    <div className="grid gap-3">
      <ManageCrumb label={category.name} />
      <BackLink
        href="/portal/manage/categories"
        label="Retour aux catégories"
      />
      <div className="grid gap-4">
        <header className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-xl"
          >
            {category.symbol}
          </span>
          <h1 className="font-heading text-[22px] font-bold tracking-tight break-words text-primary lg:text-[28px]">
            {category.name}
          </h1>
        </header>
        <div className="rounded-2xl border border-border bg-card p-4 lg:p-5">
          <EditCategoryForm
            categoryId={category.id}
            name={category.name}
            symbol={category.symbol}
            detail={detail}
          />
        </div>
      </div>
    </div>
  );
}
