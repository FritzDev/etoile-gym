import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RoundBackLink } from "@/components/round-back-link";
import { requireAccess } from "@/lib/auth/session";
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

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3">
        <RoundBackLink
          href="/portal/manage/accounts"
          label="Retour aux comptes"
        />
        <h1 className="font-heading text-[22px] font-bold tracking-tight text-primary lg:text-[28px]">
          Ajouter un compte
        </h1>
      </header>
      <div className="rounded-2xl border border-border bg-card p-4 lg:p-5">
        <NewAccountForm />
      </div>
    </div>
  );
}
