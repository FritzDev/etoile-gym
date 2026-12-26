"use client";

import { cn } from "cn";
import { ChevronRightIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useId, useState } from "react";
import { ModelPhoto } from "@/components/model-photo";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useHydrated } from "@/components/use-hydrated";
import { useListNavigation } from "@/components/use-list-navigation";
import { pieceCount } from "@/lib/catalogue/article-labels";
import { formatDateTime } from "@/lib/core/dates";
import { listHref } from "@/lib/core/list-url";
import {
  groupLossesByArticle,
  groupLossesByTeam,
} from "@/lib/reservations/loss-groups";
import type { LossFilters, LossPageItem } from "@/lib/reservations/returns";
import { ListMore, useListPages } from "../../list-pages";
import { loadLossesPage } from "../../list-pages.actions";
import {
  missingPiecesLabel,
  sizeListLabel,
  teamLossDetail,
} from "./loss-labels";

const base = "/portal/manage/losses";

type View = "article" | "team";

export function LossesScreen({
  renderKey,
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  active,
}: {
  // The server's render: the keyed lines below belong to it, while the search
  // and the chosen reading stay mounted across renders.
  renderKey: string;
  initialItems: LossPageItem[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: LossFilters;
  active: boolean;
}) {
  // The computer offers both readings of the same lines; the phone keeps the
  // board's cards by article. The choice lives here, not in the keyed list: a
  // search must not drop it.
  const [view, setView] = useState<View>("article");

  return (
    <div className="grid gap-3 lg:gap-4">
      <div className="flex flex-wrap items-center gap-2 lg:gap-3">
        <LossSearch search={filters.search} active={active} />
        <ViewSwitch view={view} onChange={setView} />
      </div>

      <LossesLines
        key={renderKey}
        initialItems={initialItems}
        initialNextCursor={initialNextCursor}
        loadedPages={loadedPages}
        filters={filters}
        active={active}
        view={view}
      />
    </div>
  );
}

function ViewSwitch({
  view,
  onChange,
}: {
  view: View;
  onChange: (view: View) => void;
}) {
  return (
    <fieldset
      aria-label="Regroupement"
      className="hidden min-w-0 items-center gap-1 rounded-xl bg-secondary p-1 lg:flex"
    >
      {(
        [
          ["article", "Par article"],
          ["team", "Par équipe"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={cn(
            "inline-flex min-h-11 items-center rounded-lg px-3 text-[13px] font-semibold focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            view === value
              ? "bg-card text-primary shadow-sm"
              : "text-muted-foreground hover:text-primary",
          )}
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}

function LossesLines({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  active,
  view,
}: {
  initialItems: LossPageItem[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: LossFilters;
  active: boolean;
  view: View;
}) {
  const query = { q: filters.search || undefined };
  const href = (page: number) => listHref(base, query, page);
  const list = useListPages<LossPageItem>({
    initialItems,
    initialNextCursor,
    loadedPages,
    loadPage: (cursor) => loadLossesPage({ cursor, filters }),
    pageHref: href,
    storageKey: `losses:${JSON.stringify(query)}`,
    failedMessage: "La suite des manquants n’a pas pu se charger.",
  });

  return (
    <>
      <p className="px-1 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} ligne{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>

      {list.items.length === 0 ? (
        <EmptyState active={active} />
      ) : (
        <>
          {/* « Par équipe » only exists from lg up: below that the switch is
              hidden, so the cards by article must show whatever was chosen
              (docs/design/redesign/README.md, Losses). */}
          <div className={cn(view === "team" && "lg:hidden")}>
            <ArticleGroups items={list.items} />
          </div>
          {view === "team" ? (
            <div className="hidden lg:block">
              <TeamGroups items={list.items} />
            </div>
          ) : null}
        </>
      )}

      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </>
  );
}

function LossSearch({ search, active }: { search: string; active: boolean }) {
  const id = useId();
  const { isPending, navigate } = useListNavigation();
  // The field is React-controlled: what is typed before React takes over is
  // reverted when it does, so the form stays disabled until then
  // (docs/lessons-learned.md, L35).
  const hydrated = useHydrated();
  // The field follows the address: « Tout effacer » and the back button must
  // not leave a term the list no longer has (docs/lessons-learned.md, L52).
  const [term, setTerm] = useState(search);

  useEffect(() => {
    setTerm(search);
  }, [search]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    const value = term.trim();
    if (value !== "") {
      params.set("q", value);
    }
    const query = params.toString();
    navigate(query === "" ? base : `${base}?${query}`);
  }

  return (
    <search className="min-w-0 flex-1">
      <form
        action={base}
        method="get"
        onSubmit={apply}
        aria-busy={isPending}
        className="flex flex-wrap items-center gap-2"
      >
        <span className="relative min-w-0 flex-1">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={`${id}q`}
            name="q"
            type="search"
            aria-label="Rechercher"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Article, équipe ou coach"
            autoComplete="off"
            enterKeyHint="search"
            disabled={!hydrated || isPending}
            className="h-12 rounded-xl border-border bg-card pr-3 pl-9 lg:h-11"
          />
        </span>
        <Button
          type="submit"
          variant="secondary"
          aria-label="Rechercher"
          disabled={!hydrated || isPending}
          className="h-12 w-12 shrink-0 rounded-xl px-0 lg:h-11 lg:w-auto lg:px-4"
        >
          <SearchIcon aria-hidden="true" className="size-5 lg:hidden" />
          <span className="hidden lg:inline">Rechercher</span>
        </Button>
        {active ? (
          <Link
            href={base}
            replace
            className="inline-flex min-h-11 items-center px-1 text-sm text-primary underline underline-offset-4"
          >
            Tout effacer
          </Link>
        ) : null}
      </form>
    </search>
  );
}

function EmptyState({ active }: { active: boolean }) {
  return (
    <div className="grid gap-2 rounded-2xl border border-border bg-card p-6 text-center">
      <p className="font-medium">
        {active
          ? "Aucun manquant ne correspond à cette recherche."
          : "Aucun article manquant ou abîmé."}
      </p>
      {active ? (
        <p>
          <Link
            href={base}
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Tout effacer
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function ArticleGroups({ items }: { items: LossPageItem[] }) {
  return (
    <ul className="grid items-start gap-3 lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
      {groupLossesByArticle(items).map((group) => (
        <li key={group.articleModelId} data-loss-group={group.articleModelName}>
          <article className="grid gap-3 rounded-2xl border border-border bg-card p-3.5 lg:p-4">
            <div className="flex items-start gap-3">
              <ModelPhoto
                photoKey={group.photoKey}
                className="size-11 shrink-0 rounded-xl lg:size-12"
              />
              <div className="grid min-w-0 flex-1 gap-1">
                <h2 className="text-[15px] font-semibold break-words text-primary">
                  {group.articleModelName}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {sizeListLabel(group.labels)} ·{" "}
                  <span className="font-semibold text-status-danger-foreground">
                    {pieceCount(group.missingQty)}
                  </span>
                </p>
                <LossBadge />
              </div>
            </div>
            <ul className="grid gap-1.5">
              {group.lines.map((line) => (
                <LossEvent key={line.id} line={line} />
              ))}
            </ul>
          </article>
        </li>
      ))}
    </ul>
  );
}

function TeamGroups({ items }: { items: LossPageItem[] }) {
  return (
    <ul className="overflow-hidden rounded-2xl border border-border bg-card">
      {groupLossesByTeam(items).map((group) => (
        <li
          key={group.teamId}
          data-loss-team={group.teamName}
          className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 last:border-b-0"
        >
          <span className="min-w-0 flex-1 text-[15px] font-semibold break-words text-primary">
            {group.teamName}
          </span>
          <span className="order-3 w-full text-[13px] text-muted-foreground lg:order-none lg:w-auto lg:flex-[2] lg:basis-64">
            {teamLossDetail(group)}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <LossBadge />
            <span className="text-xs font-semibold text-status-danger-foreground">
              {pieceCount(group.missingQty)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function LossBadge() {
  return (
    <StatusBadge tone="danger" className="justify-self-start px-2 text-[11px]">
      Manquant ou abîmé
    </StatusBadge>
  );
}

function LossEvent({ line }: { line: LossPageItem }) {
  return (
    <li data-loss={line.lineId}>
      <Link
        href={`/portal/manage/reservations/${line.reservationId}`}
        className="flex min-h-11 items-center justify-between gap-2 rounded-[10px] bg-muted px-2.5 py-2 text-[13px] hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="grid min-w-0 gap-0.5">
          <span className="font-medium break-words">
            {line.teamName}{" "}
            <span className="font-normal text-muted-foreground">
              · taille {line.label}
            </span>
          </span>
          <span className="text-xs text-muted-foreground break-words">
            {missingPiecesLabel(line.missingQty)} · {returnMoment(line)}
          </span>
        </span>
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      </Link>
    </li>
  );
}

// When the return was recorded, and by whom. The database check for RETURNED
// guarantees both; the guards only keep the screen honest if one is ever
// missing.
function returnMoment(loss: LossPageItem) {
  const when = loss.returnedAt
    ? `Retour du ${formatDateTime(loss.returnedAt)}`
    : "Retour enregistré";
  const who = loss.returnedByName ? ` par ${loss.returnedByName}` : "";
  return `${when}${who}`;
}
