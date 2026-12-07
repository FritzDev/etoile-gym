import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { requireAccess } from "@/lib/auth/session";
import { listActiveColours } from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import { NewModelForm } from "./new-model-form";

export const metadata: Metadata = { title: "Ajouter un costume" };

export default function NewModelPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewModel />
    </Suspense>
  );
}

async function NewModel() {
  await requireAccess("ADMIN");
  const colours = await listActiveColours(db);

  return <NewModelForm colours={colours} formId="new-costume-form" />;
}
