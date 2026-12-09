import { cn } from "cn";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InitialsAvatar } from "@/components/initials-avatar";
import { PageSkeleton } from "@/components/page-skeleton";
import { PersonSummary } from "@/components/person-summary";
import { RoundBackLink } from "@/components/round-back-link";
import { Section } from "@/components/section";
import { ManageCrumb } from "@/components/shell/manage-crumb";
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
    <div className="grid gap-4">
      <ManageCrumb label={account.name} />
      <header className="flex items-start gap-3">
        <RoundBackLink href={from} label="Retour aux comptes" />
        <InitialsAvatar name={account.name} className="size-11 lg:size-14" />
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <PersonSummary
              headingLevel={1}
              name={account.name}
              personRole={account.role}
              teams={account.teams}
              suffix={isSelf ? " (vous)" : null}
            />
            <StateBadge state={account.state} />
          </div>
          <p className="break-all text-sm text-muted-foreground">
            {account.email}
          </p>
          <Link
            href="/portal/manage/teams"
            className="flex min-h-11 w-fit items-center text-[13px] font-semibold text-status-information-foreground underline-offset-4 hover:underline"
          >
            Gérer les équipes
          </Link>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start">
        {/*
          « Informations » spans both rows, so the second row takes its extra
          height and « Accès » sits just under the link card, in the DOM order
          a phone reads: link, Informations, Accès.
        */}
        {deactivated ? null : (
          <div className="lg:col-start-2 lg:row-start-1">
            <LinkSection
              key={account.id}
              userId={account.id}
              name={account.name}
              kind={linkKindFor(account.state)}
              status={status}
              replacesLink={account.link !== null && !account.link.expired}
            />
          </div>
        )}

        <Section
          title="Informations"
          className="lg:col-start-1 lg:row-span-2 lg:row-start-1"
        >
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

        <div
          className={cn(
            "lg:col-start-2",
            // Without a link section the access one takes the first row, or a
            // blank hole would sit above it on a computer.
            deactivated ? "lg:row-start-1" : "lg:row-start-2",
          )}
        >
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
        </div>
      </div>
    </div>
  );
}
