import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RoundBackLink } from "@/components/round-back-link";
import { requireAccess } from "@/lib/auth/session";
import { nextColourSortOrder } from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import { NewColourForm } from "./new-colour-form";

export const metadata: Metadata = { title: "Ajouter une couleur" };

export default function NewColourPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewColour />
    </Suspense>
  );
}

async function NewColour() {
  await requireAccess("ADMIN");
  // The new colour goes after the ones the whole list already holds, not after
  // the page on screen (docs/DECISIONS.md, 036).
  const nextSortOrder = await nextColourSortOrder(db);

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3">
        <RoundBackLink
          href="/portal/manage/colours"
          label="Retour aux couleurs"
        />
        <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
          Ajouter une couleur
        </h1>
      </header>
      <div className="rounded-2xl border border-border bg-card p-4 lg:p-5">
        <NewColourForm nextSortOrder={nextSortOrder} />
      </div>
    </div>
  );
}
