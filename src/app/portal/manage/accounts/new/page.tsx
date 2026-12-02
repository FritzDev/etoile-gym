import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { listActiveTeams } from "@/lib/teams/teams";
import { NewAccountForm } from "./new-account-form";

export const metadata: Metadata = { title: "Ajouter un compte" };

export default function NewAccountPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewAccount />
    </Suspense>
  );
}

async function NewAccount() {
  await requireAccess("ADMIN");
  const teams = await listActiveTeams(db);

  return (
    <div className="grid gap-2">
      <BackLink href="/portal/manage/accounts" label="Comptes" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Ajouter un compte
          </h1>
          <CardDescription>
            Un lien d’activation sera créé : envoyez-le à la personne pour
            qu’elle choisisse son mot de passe.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NewAccountForm teams={teams} />
        </CardContent>
      </Card>
    </div>
  );
}
