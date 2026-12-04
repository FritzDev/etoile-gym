"use client";

import { StatusBadge } from "@/components/status-badge";
import { pieceCount } from "@/lib/catalogue/costume-labels";
import { formatDateTime } from "@/lib/core/dates";
import { listHref } from "@/lib/core/list-url";
import type { LossFilters, LossPageItem } from "@/lib/reservations/returns";
import { ListMore, useListPages } from "../../list-pages";
import { loadLossesPage } from "../../list-pages.actions";

const base = "/portal/manage/losses";

export function LossesList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
}: {
  initialItems: LossPageItem[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: LossFilters;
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
    <div className="grid gap-3">
      <p className="px-1 text-sm text-muted-foreground" aria-live="polite">
        {list.items.length} ligne{list.items.length > 1 ? "s" : ""}
        {list.nextCursor === null ? "" : " affichées"}
      </p>
      <ul className="grid gap-2">
        {list.items.map((loss) => (
          <li
            key={loss.id}
            data-loss={loss.lineId}
            className="grid gap-1 rounded-lg border p-3"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium break-words">
                {loss.costumeModelName} — taille {loss.label}
              </span>
              <StatusBadge tone="danger" className="px-2 text-xs">
                Manquant ou abîmé
              </StatusBadge>
            </span>
            <span className="text-sm text-muted-foreground">
              {pieceCount(loss.missingQty)} · « {loss.teamName} » · coach{" "}
              {loss.coachName}
            </span>
            <span className="text-sm text-muted-foreground">
              {recordedMessage(loss)}
            </span>
          </li>
        ))}
      </ul>
      <ListMore list={list} nextHref={href(list.pages + 1)} />
    </div>
  );
}

// When and by whom the return was recorded. The database check for RETURNED
// guarantees both; the guards only keep the screen honest if one is ever
// missing, the way the handout page guards its dates and names.
function recordedMessage(loss: LossPageItem) {
  const when = loss.returnedAt
    ? ` enregistré le ${formatDateTime(loss.returnedAt)}`
    : " enregistré";
  const who = loss.returnedByName ? ` par ${loss.returnedByName}` : "";
  return `Retour${when}${who}, sur ${pieceCount(loss.quantity)} réservée${
    loss.quantity > 1 ? "s" : ""
  }.`;
}
