"use client";

import {
  ChevronRightIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { InitialsAvatar } from "@/components/initials-avatar";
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
    <div>
      <p className="px-4 pt-3 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} compte{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichés"}
      </p>
      <ul className="divide-y divide-border">
        {list.items.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            from={href(list.pages)}
            currentUserId={currentUserId}
          />
        ))}
      </ul>
      <div className="grid gap-2 p-4">
        <ListMore list={list} nextHref={href(list.pages + 1)} />
      </div>
    </div>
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
    <li>
      <div className="flex items-center gap-1 pr-2">
        <Link
          href={itemHref(base, account.id, from)}
          className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <InitialsAvatar name={account.name} />
          <span className="grid min-w-0 flex-1 gap-1">
            <PersonSummary
              name={account.name}
              personRole={account.role}
              teams={account.teams}
              suffix={account.id === currentUserId ? " (vous)" : null}
              className="text-[14px]"
            />
            <span className="break-all text-[13px] text-muted-foreground">
              {account.email}
            </span>
            {account.link ? (
              <span className="text-[13px] text-muted-foreground">
                {linkStatus(account)}
              </span>
            ) : null}
            <StateBadge state={account.state} className="justify-self-start" />
          </span>
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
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
                  className="size-11 shrink-0"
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
        <p role="alert" className="px-4 pb-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}
