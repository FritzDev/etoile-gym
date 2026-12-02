import { UserPlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { listAccounts } from "@/lib/accounts/accounts";
import { linkStatus } from "@/lib/accounts/messages";
import { requireAccess } from "@/lib/auth/session";
import { db } from "@/lib/core/db";
import { roleLabels } from "@/lib/core/navigation";
import { StateBadge } from "./account-badges";

export const metadata: Metadata = { title: "Comptes" };

export default function AccountsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Accounts />
    </Suspense>
  );
}

async function Accounts() {
  const user = await requireAccess("ADMIN");
  const accounts = await listAccounts(db);

  return (
    <div className="grid gap-2">
      <BackLink href="/portal/manage" label="Gestion" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Comptes
          </h1>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Link
            href="/portal/manage/accounts/new"
            className={buttonVariants({ className: "h-11 w-full" })}
          >
            <UserPlusIcon aria-hidden="true" />
            Ajouter un compte
          </Link>
          <ul className="grid gap-2">
            {accounts.map((account) => (
              <li key={account.id}>
                <Link
                  href={`/portal/manage/accounts/${account.id}`}
                  className="grid gap-1 rounded-lg border p-3 hover:bg-muted"
                >
                  <span className="font-medium break-words">
                    {account.name}
                    {account.id === user.id ? " (vous)" : null}
                  </span>
                  <span className="break-all text-muted-foreground">
                    {account.email}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <StateBadge state={account.state} />
                    <span>{roleLabels[account.role]}</span>
                  </span>
                  {account.role === "COACH" ? (
                    <span className="text-muted-foreground">
                      {account.teams.length === 0
                        ? "Aucune équipe"
                        : account.teams.map((team) => team.name).join(", ")}
                    </span>
                  ) : null}
                  {account.link ? (
                    <span className="text-muted-foreground">
                      {linkStatus(account)}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
