import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { PersonSummary } from "@/components/person-summary";
import { Section } from "@/components/section";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { accountIdSchema } from "@/lib/accounts/account-schemas";
import { findAccount } from "@/lib/accounts/accounts";
import { linkKindFor, linkStatus } from "@/lib/accounts/messages";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { safeListHref } from "@/lib/core/list-url";
import { StateBadge } from "../account-badges";
import { AccessSection } from "./access-section";
import { EditAccountForm } from "./edit-account-form";
import { LinkSection } from "./link-section";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Compte" };

export default function AccountPage({
  params,
  searchParams,
}: PageProps<"/portal/manage/accounts/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Account({
  params,
  searchParams,
}: Pick<PageProps<"/portal/manage/accounts/[id]">, "params" | "searchParams">) {
  const user = await requireAccess("ADMIN");
  const id = accountIdSchema.safeParse((await params).id);
  const account = id.success ? await findAccount(db, id.data) : null;
  if (!account) {
    notFound();
  }
  const from = safeListHref(
    (await searchParams).from,
    "/portal/manage/accounts",
  );
  const isSelf = account.id === user.id;
  const deactivated = account.state === "deactivated";
  const status = linkStatus(account);
  // Taking this role away, or deactivating them, cancels every pending link.
  const isActiveAdmin = account.role === "ADMIN" && account.state === "active";

  // Each part is keyed by the account: nothing typed or shown for one account
  // may carry over to another.
  return (
    <div className="grid gap-3">
      <BackLink href={from} label="Comptes" />
      <Card>
        <CardHeader>
          <PersonSummary
            headingLevel={1}
            name={account.name}
            personRole={account.role}
            teams={account.teams}
            suffix={isSelf ? " (vous)" : null}
          />
          <p className="break-all text-muted-foreground">{account.email}</p>
        </CardHeader>
        <CardContent className="grid gap-2">
          <StateBadge state={account.state} />
          {status ? <p className="text-muted-foreground">{status}</p> : null}
        </CardContent>
      </Card>

      {deactivated ? null : (
        <Section title="Lien pour le mot de passe">
          <LinkSection
            key={account.id}
            userId={account.id}
            name={account.name}
            kind={linkKindFor(account.state)}
            replacesLink={account.link !== null && !account.link.expired}
          />
        </Section>
      )}

      <Section title="Informations">
        <EditAccountForm
          key={account.id}
          account={{
            id: account.id,
            name: account.name,
            email: account.email,
            role: account.role,
            version: account.version,
          }}
          isSelf={isSelf}
          isActiveAdmin={isActiveAdmin}
        />
      </Section>

      <Section title="Accès">
        <AccessSection
          key={account.id}
          userId={account.id}
          name={account.name}
          email={account.email}
          role={account.role}
          deactivated={deactivated}
          isSelf={isSelf}
          isActiveAdmin={isActiveAdmin}
        />
      </Section>
    </div>
  );
}
