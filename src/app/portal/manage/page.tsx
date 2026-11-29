import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/session";

export const metadata: Metadata = { title: "Gestion" };

export default function ManagePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Manage />
    </Suspense>
  );
}

async function Manage() {
  await requireAccess("ADMIN");

  return (
    <Card>
      <CardHeader>
        <h1 className="font-heading text-xl font-semibold text-primary">
          Gestion
        </h1>
      </CardHeader>
      <CardContent>
        <p>La gestion des comptes arrivera bientôt.</p>
      </CardContent>
    </Card>
  );
}
