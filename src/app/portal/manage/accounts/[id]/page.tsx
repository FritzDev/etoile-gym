import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { accountIdSchema } from "@/lib/accounts/account-schemas";
import { findAccount } from "@/lib/accounts/accounts";
import { linkKindFor, linkStatus } from "@/lib/accounts/messages";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { roleLabels } from "@/lib/core/navigation";
import { StateBadge } from "../account-badges";
import { AccessSection } from "./access-section";
import { EditAccountForm } from "./edit-account-form";
import { LinkSection } from "./link-section";

// Without the name: titles stay in the history of a shared phone.
export const metadata: Metadata = { title: "Compte" };

export default function AccountPage({
  params,
}: PageProps<"/portal/manage/accounts/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account params={params} />
    </Suspense>
  );
}

async function Account({
  params,
}: Pick<PageProps<"/portal/manage/accounts/[id]">, "params">) {
  const user = await requireAccess("ADMIN");
  const id = accountIdSchema.safeParse((await params).id);
  const account = id.success ? await findAccount(db, id.data) : null;
  if (!account) {
    notFound();
  }
  const isSelf = account.id === user.id;
  const deactivated = account.state === "deactivated";
  const status = linkStatus(account);
  // Taking this role away, or deactivating them, cancels every pending link.
  const isActiveAdmin = account.role === "ADMIN" && account.state === "active";

  // Each part is keyed by the account: nothing typed or shown for one account
  // may carry over to another.
  return (
    <div className="grid gap-3">
      <BackLink href="/portal/manage/accounts" label="Comptes" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold break-words text-primary">
            {account.name}
            {isSelf ? " (vous)" : null}
          </h1>
          <p className="break-all text-muted-foreground">{account.email}</p>
        </CardHeader>
        <CardContent className="grid gap-2">
          <p className="flex flex-wrap items-center gap-2">
            <StateBadge state={account.state} />
            <span>{roleLabels[account.role]}</span>
          </p>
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
          deactivated={deactivated}
          isSelf={isSelf}
          isActiveAdmin={isActiveAdmin}
        />
      </Section>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold text-primary">
          {title}
        </h2>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
