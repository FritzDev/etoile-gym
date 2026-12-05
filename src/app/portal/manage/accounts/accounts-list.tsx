"use client";

import { MoreHorizontalIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { leaveWithoutAccess } from "@/components/leave-without-access";
import { PersonSummary } from "@/components/person-summary";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { useLeaveScreen } from "@/components/use-leave-screen";
import type { AccountFilters, AccountSummary } from "@/lib/accounts/accounts";
import {
  accountReactivatedMessage,
  linkStatus,
  refusalMessage,
} from "@/lib/accounts/messages";
import { itemHref, listHref } from "@/lib/core/list-url";
import { ListMore, useListPages } from "../../list-pages";
import { loadAccountsPage } from "../../list-pages.actions";
import { StateBadge } from "./account-badges";
import { reactivateAccount } from "./actions";

const base = "/portal/manage/accounts";

export function AccountsList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  currentUserId,
}: {
  initialItems: AccountSummary[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: AccountFilters;
  currentUserId: string;
}) {
  const query = {
    q: filters.search || undefined,
    role: filters.role ?? undefined,
    state: filters.state !== "active" ? filters.state : undefined,
  };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<AccountSummary>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) =>
      loadAccountsPage({
        cursor,
        filters: {
          search: filters.search,
          role: filters.role ?? "all",
          state: filters.state,
        },
      }),
    pageHref: href,
    storageKey: `accounts:${JSON.stringify(query)}`,
    failedMessage: "La suite des comptes n’a pas pu se charger.",
  });

  return (
    <>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} compte{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichés"}
      </p>
      <ul className="grid gap-2">
        {list.items.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            from={href(list.pages)}
            currentUserId={currentUserId}
          />
        ))}
      </ul>
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </>
  );
}

function AccountRow({
  account,
  from,
  currentUserId,
}: {
  account: AccountSummary;
  from: string;
  currentUserId: string;
}) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useLeaveScreen(() => setError(undefined));

  async function reactivate() {
    setPending(true);
    setError(undefined);
    try {
      const result = await reactivateAccount({ userId: account.id });
      if (leaveWithoutAccess(result.status)) {
        return;
      }
      setPending(false);
      if (result.status === "reactivated") {
        toast.add({ title: accountReactivatedMessage, type: "success" });
      } else if (
        result.status !== "signed-out" &&
        result.status !== "forbidden"
      ) {
        setError(refusalMessage(result.status));
        toast.add({ title: refusalMessage(result.status), type: "error" });
      }
    } catch {
      setPending(false);
      setError(refusalMessage("failed"));
      toast.add({ title: refusalMessage("failed"), type: "error" });
    }
  }

  return (
    <li className="rounded-lg border">
      <div className="flex items-center gap-2">
        <Link
          href={itemHref(base, account.id, from)}
          className="grid min-w-0 flex-1 gap-1 p-3 hover:bg-muted"
        >
          <PersonSummary
            name={account.name}
            personRole={account.role}
            teams={account.teams}
            suffix={account.id === currentUserId ? " (vous)" : null}
          />
          <span className="break-all text-muted-foreground">
            {account.email}
          </span>
          <StateBadge state={account.state} />
          {account.link ? (
            <span className="text-muted-foreground">{linkStatus(account)}</span>
          ) : null}
        </Link>
        {account.state === "deactivated" ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={!hydrated || pending}
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  className="mr-2 size-11 shrink-0"
                />
              }
            >
              <MoreHorizontalIcon aria-hidden="true" />
              <span className="sr-only">{`Actions pour le compte ${account.name}`}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                className="h-11"
                disabled={pending}
                onClick={() => void reactivate()}
              >
                <RotateCcwIcon aria-hidden="true" />
                Réactiver
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="px-3 pb-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}
