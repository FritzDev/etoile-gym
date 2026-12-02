import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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

  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage/catalogue" label="Catalogue" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Ajouter un costume
          </h1>
        </CardHeader>
        <CardContent>
          <NewModelForm colours={colours} />
        </CardContent>
      </Card>
    </div>
  );
}
