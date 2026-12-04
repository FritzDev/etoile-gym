"use client";

import Link from "next/link";
import { PersonSummary } from "@/components/person-summary";
import type { AccountFilters, AccountSummary } from "@/lib/accounts/accounts";
import { linkStatus } from "@/lib/accounts/messages";
import { itemHref, listHref } from "@/lib/core/list-url";
import { ListMore, useListPages } from "../../list-pages";
import { loadAccountsPage } from "../../list-pages.actions";
import { StateBadge } from "./account-badges";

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
  };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<AccountSummary>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) =>
      loadAccountsPage({
        cursor,
        filters: { search: filters.search, role: filters.role ?? "all" },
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
          <li key={account.id}>
            <Link
              href={itemHref(base, account.id, href(list.pages))}
              className="grid gap-1 rounded-lg border p-3 hover:bg-muted"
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
                <span className="text-muted-foreground">
                  {linkStatus(account)}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </>
  );
}
