"use client";

import { cn } from "cn";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ModelPhoto } from "@/components/model-photo";
import { retryToast } from "@/components/retry-toast";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import type {
  CatalogueFilters,
  CatalogueListItem,
} from "@/lib/catalogue/catalogue-browse";
import { categoryLabels } from "@/lib/catalogue/costume-labels";
import { availableCountLabel } from "@/lib/catalogue/messages";
import { stockTone } from "@/lib/catalogue/stock-tone";
import { loadCataloguePage } from "./actions";
import { catalogueHref, catalogueQuery } from "./catalogue-url";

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
  sizeLabel,
  colourName,
}: {
  initialItems: CatalogueListItem[];
  initialNextCursor: string | null;
  loadedPages: number;
  filters: CatalogueFilters;
  // What the chosen size and colour are called: the card says what its count is
  // about, so it can never look like the model's total.
  sizeLabel: string | null;
  colourName: string | null;
}) {
  const [items, setItems] = useState(initialItems);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const [pages, setPages] = useState(loadedPages);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const loadingRef = useRef(false);
  const pagesRef = useRef(loadedPages);
  // The page keys this component on the server render, so a fresh read mounts
  // a new instance and unmounts this one (docs/DECISIONS.md, 021, 044). An
  // answer that arrives after that has no list to append to and must not move
  // the address.
  const alive = useRef(true);
  // The toaster outlives this list. Close its retry toast when the list goes,
  // or its stale `loadMore` would run on an unmounted component.
  const retryToastId = useRef<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const storageKey = `${scrollStorageKey}:${JSON.stringify(catalogueQuery(filters))}`;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (retryToastId.current) {
        toast.close(retryToastId.current);
        retryToastId.current = null;
      }
    };
  }, []);

  const loadMore = useCallback(async () => {
    const cursor = nextCursor;
    if (cursor === null || loadingRef.current) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const result = await loadCataloguePage({ cursor, filters });
      if (!alive.current) {
        return;
      }
      if (result.status !== "ok") {
        setFailed(true);
        retryToastId.current = retryToast(
          loadFailedMessage,
          () => void loadMore(),
        );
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
      if (!alive.current) {
        return;
      }
      // The error itself is never shown: it could hold private details.
      setFailed(true);
      retryToastId.current = retryToast(
        loadFailedMessage,
        () => void loadMore(),
      );
    } finally {
      if (alive.current) {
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

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
        {items.map((model) => (
          <ModelCard
            key={model.id}
            model={model}
            from={returnHref}
            sizeLabel={sizeLabel}
            colourName={colourName}
          />
        ))}
      </ul>

      {loading ? (
        <div
          className="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]"
          role="status"
        >
          <span className="sr-only">Chargement de la suite…</span>
          {["one", "two"].map((key) => (
            <Skeleton key={key} className="aspect-[3/4] w-full bg-secondary" />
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
            className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-3 font-medium text-primary"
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
  from,
  sizeLabel,
  colourName,
}: {
  model: CatalogueListItem;
  // The catalogue address this card came from, encoded for the detail's link.
  from: string;
  sizeLabel: string | null;
  colourName: string | null;
}) {
  const stock = model.soldOut
    ? "Épuisé"
    : availableCountLabel(model.availableQty, sizeLabel, colourName);

  return (
    <li>
      <Link
        href={`/portal/catalogue/${model.id}?from=${from}`}
        data-sold-out={model.soldOut ? "true" : undefined}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50 hover:border-ring"
      >
        <div className="relative block aspect-[4/3] w-full overflow-hidden bg-secondary">
          <ModelPhoto
            photoKey={model.photoKey}
            className={cn(
              "size-full rounded-none",
              model.soldOut && "opacity-60",
            )}
          />
          <span className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)]">
            <StatusBadge
              tone={stockTone(model.availableQty, model.soldOut)}
              className="px-2 py-0.5 text-[11px] leading-5"
            >
              {stock}
            </StatusBadge>
          </span>
        </div>
        <span className="flex min-w-0 flex-col gap-0.5 px-3 pt-2.5 pb-3">
          <span className="font-heading text-sm font-semibold break-words text-primary">
            {model.name}
          </span>
          <span className="text-xs text-muted-foreground">
            {categoryLabels[model.category]}
          </span>
          {model.colours.length === 0 ? null : (
            <span className="line-clamp-2 text-xs text-muted-foreground">
              {model.colours.join(" · ")}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
