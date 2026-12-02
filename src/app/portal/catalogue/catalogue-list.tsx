"use client";

import { cn } from "cn";
import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import type {
  CatalogueFilters,
  CatalogueListItem,
} from "@/lib/catalogue/catalogue-browse";
import type { ColourOption } from "@/lib/catalogue/colors";
import { categoryLabels } from "@/lib/catalogue/costume-labels";
import { availableCountLabel } from "@/lib/catalogue/messages";
import { loadCataloguePage } from "./actions";
import { catalogueHref, catalogueQuery } from "./catalogue-url";
import { ModelPhoto } from "./model-photo";

const loadMoreLabel = "Voir plus";
const loadFailedMessage = "La suite du catalogue n’a pas pu se charger.";
const scrollStorageKey = "catalogue-scroll";

// The list and its infinite scroll. The first page comes from the server; the
// next ones are asked for when the sentinel nears the screen, and appended
// here, so the address gains a page count without a navigation that would jump
// to the top. « Voir plus » is a real link: without JavaScript, or when the
// observer cannot help, it opens the same list with one more page.
export function CatalogueList({
  initialItems,
  initialNextCursor,
  loadedPages,
  filters,
  size,
  colour,
}: {
  initialItems: CatalogueListItem[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: CatalogueFilters;
  size: string | null;
  colour: ColourOption | null;
}) {
  const [items, setItems] = useState(initialItems);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const [pages, setPages] = useState(loadedPages);
  const [server, setServer] = useState({
    items: initialItems,
    nextCursor: initialNextCursor,
    pages: loadedPages,
  });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const loadingRef = useRef(false);
  const pagesRef = useRef(loadedPages);
  // Which server render the list belongs to: an answer to a load started
  // before a fresh read no longer applies to the list on screen.
  const renderToken = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const storageKey = `${scrollStorageKey}:${JSON.stringify(catalogueQuery(filters))}`;

  // A new server render replaces what this client had loaded: applying the
  // filters again, or a refresh, shows the request's first page and today's
  // stock, in step with the address (docs/DECISIONS.md, 021, 043). A load
  // already in flight belongs to the previous list and is dropped when it
  // answers.
  if (
    server.items !== initialItems ||
    server.nextCursor !== initialNextCursor ||
    server.pages !== loadedPages
  ) {
    renderToken.current += 1;
    loadingRef.current = false;
    setServer({
      items: initialItems,
      nextCursor: initialNextCursor,
      pages: loadedPages,
    });
    setItems(initialItems);
    setNextCursor(initialNextCursor);
    setPages(loadedPages);
    setLoading(false);
    setFailed(false);
    pagesRef.current = loadedPages;
  }

  const loadMore = useCallback(async () => {
    const cursor = nextCursor;
    if (cursor === null || loadingRef.current) {
      return;
    }
    const token = renderToken.current;
    loadingRef.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const result = await loadCataloguePage({ cursor, filters });
      if (token !== renderToken.current) {
        return;
      }
      if (result.status !== "ok") {
        setFailed(true);
        toast.add({ title: loadFailedMessage, type: "error" });
        return;
      }
      setItems((current) => {
        const seen = new Set(current.map(({ id }) => id));
        return [...current, ...result.items.filter(({ id }) => !seen.has(id))];
      });
      setNextCursor(result.nextCursor);
      const nextPage = pagesRef.current + 1;
      pagesRef.current = nextPage;
      setPages(nextPage);
      // Keep the address, without a navigation: the pages are already here.
      // A null state makes Next.js copy its own history state and learn the
      // new URL, which keeps the back button on the loaded pages.
      window.history.replaceState(
        null,
        "",
        catalogueHref(catalogueQuery(filters), nextPage),
      );
    } catch {
      if (token !== renderToken.current) {
        return;
      }
      // The error itself is never shown: it could hold private details.
      setFailed(true);
      toast.add({ title: loadFailedMessage, type: "error" });
    } finally {
      // A fresh read already reset these: they belong to the list on screen.
      if (token === renderToken.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [filters, nextCursor]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || nextCursor === null || failed) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      // Start loading before the end is on screen, so the list rarely ends.
      { rootMargin: "300px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [failed, loadMore, nextCursor]);

  // The page count is in the address; the exact scroll position is kept here
  // as a fallback for a reload that dropped the preserved route. The last
  // scroll event already holds the place, so leaving the screen saves nothing:
  // Next.js may already show the detail page when the cleanup runs.
  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem(storageKey, String(window.scrollY));
      } catch {
        // Storage can be blocked: only the fallback is lost.
      }
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [storageKey]);

  useEffect(() => {
    if (restored.current || loadedPages <= 1) {
      return;
    }
    restored.current = true;
    try {
      const stored = sessionStorage.getItem(storageKey);
      // A fallback is used once: a later visit starts from where that visit
      // last was, not from an old place.
      sessionStorage.removeItem(storageKey);
      const top = stored === null ? Number.NaN : Number(stored);
      if (Number.isFinite(top)) {
        window.scrollTo(0, top);
      }
    } catch {
      // Storage can be blocked: the list stays at the top.
    }
  }, [loadedPages, storageKey]);

  const nextHref = catalogueHref(catalogueQuery(filters), pages + 1);
  // The detail's « Catalogue » link comes back to this exact list.
  const returnHref = encodeURIComponent(
    catalogueHref(catalogueQuery(filters), pages),
  );

  return (
    <>
      <p className="px-1 text-sm text-muted-foreground" aria-live="polite">
        {items.length} costume{items.length > 1 ? "s" : ""}
        {nextCursor === null ? "" : " affichés"}
      </p>

      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((model) => (
          <ModelCard
            key={model.id}
            model={model}
            size={size}
            colour={colour}
            from={returnHref}
          />
        ))}
      </ul>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2" role="status">
          <span className="sr-only">Chargement de la suite…</span>
          {["one", "two"].map((key) => (
            <Skeleton key={key} className="h-24 w-full bg-secondary" />
          ))}
        </div>
      ) : null}

      {failed ? (
        <div
          role="alert"
          className="grid gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm"
        >
          <p>{loadFailedMessage}</p>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => void loadMore()}
          >
            Réessayer
          </Button>
        </div>
      ) : null}

      {nextCursor === null ? null : (
        <div ref={sentinel} className="grid">
          <a
            href={nextHref}
            onClick={(event) => {
              event.preventDefault();
              void loadMore();
            }}
            className="inline-flex h-11 items-center justify-center rounded-lg border bg-card px-3 font-medium text-primary"
          >
            {loadMoreLabel}
          </a>
        </div>
      )}
    </>
  );
}

function ModelCard({
  model,
  size,
  colour,
  from,
}: {
  model: CatalogueListItem;
  size: string | null;
  colour: ColourOption | null;
  // The catalogue address this card came from, encoded for the detail's link.
  from: string;
}) {
  return (
    <li>
      <Link
        href={`/portal/catalogue/${model.id}?from=${from}`}
        data-sold-out={model.soldOut ? "true" : undefined}
        className={cn(
          "flex gap-3 rounded-xl border bg-card p-3 hover:bg-muted",
          model.soldOut && "bg-muted/40",
        )}
      >
        <ModelPhoto
          className={cn("size-20 shrink-0", model.soldOut && "opacity-60")}
        />
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          <span className="font-heading text-base font-semibold break-words">
            {model.name}
          </span>
          <span className="text-sm text-muted-foreground">
            {categoryLabels[model.category]}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {model.soldOut ? (
              <StatusBadge tone="danger" className="px-2 text-xs">
                Épuisé
              </StatusBadge>
            ) : null}
            <span
              className={cn(
                "text-sm",
                model.soldOut ? "text-muted-foreground" : "font-medium",
              )}
            >
              {availableCountLabel(
                model.availableQty,
                size,
                colour?.name ?? null,
              )}
            </span>
          </span>
        </span>
        <ChevronRightIcon
          aria-hidden="true"
          className="size-5 shrink-0 self-center text-muted-foreground"
        />
      </Link>
    </li>
  );
}
