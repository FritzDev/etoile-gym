import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { listColours } from "@/lib/catalogue/colour-list";
import { db } from "@/lib/core/db";
import { ColoursScreen } from "./colours-screen";

export const metadata: Metadata = { title: "Couleurs" };

export default function ColoursPage() {
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Couleurs
          </h1>
          <CardDescription>
            Les couleurs proposées dans le catalogue, avec leur nuance. Une
            couleur désactivée reste sur les costumes qui l’ont.
          </CardDescription>
        </CardHeader>
      </Card>

      <Suspense fallback={<PageSkeleton />}>
        <Colours />
      </Suspense>
    </div>
  );
}

async function Colours() {
  // The page's own access check (docs/DECISIONS.md, 024). It comes before the
  // read below, which is never cached.
  await requireAccess("ADMIN");
  const colours = await listColours(db);
  return <ColoursScreen colours={colours} />;
}
