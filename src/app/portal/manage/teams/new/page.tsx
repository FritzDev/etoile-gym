import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RoundBackLink } from "@/components/round-back-link";
import { requireAccess } from "@/lib/auth/session";
import { NewTeamForm } from "./new-team-form";

export const metadata: Metadata = { title: "Ajouter une équipe" };

export default function NewTeamPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewTeam />
    </Suspense>
  );
}

async function NewTeam() {
  await requireAccess("ADMIN");

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3">
        <RoundBackLink href="/portal/manage/teams" label="Retour aux équipes" />
        <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
          Ajouter une équipe
        </h1>
      </header>
      <div className="rounded-2xl border border-border bg-card p-4 lg:p-5">
        <NewTeamForm />
      </div>
    </div>
  );
}
