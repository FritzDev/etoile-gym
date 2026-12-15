import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RoundBackLink } from "@/components/round-back-link";
import { requireAccess } from "@/lib/auth/session";
import { NewCategoryForm } from "./new-category-form";

export const metadata: Metadata = { title: "Ajouter une catégorie" };

export default function NewCategoryPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewCategory />
    </Suspense>
  );
}

async function NewCategory() {
  await requireAccess("ADMIN");

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3">
        <RoundBackLink
          href="/portal/manage/categories"
          label="Retour aux catégories"
        />
        <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
          Ajouter une catégorie
        </h1>
      </header>
      <div className="rounded-2xl border border-border bg-card p-4 lg:p-5">
        <NewCategoryForm />
      </div>
    </div>
  );
}
