"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { retryToast } from "@/components/retry-toast";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { largestPageNumber } from "@/lib/core/pagination";

export type ListPageResult<T> =
  | { status: "ok"; items: T[]; nextCursor: string | null }
  | { status: "refused" | "invalid" };

const loadMoreLabel = "Voir plus";

// The shared infinite scroll of the portal's lists (docs/DECISIONS.md, 044 and
// 048). The first page comes from the server; the next ones are asked for when
// the sentinel nears the screen, and appended here, so the address gains a page
// count without a navigation that would jump to the top.
export function useListPages<T extends { id: string }>({
  initialItems,
  initialNextCursor,
  loadedPages,
  loadPage,
  pageHref,
  storageKey,
  failedMessage,
}: {
  initialItems: T[];
  initialNextCursor: string | null;
  loadedPages: number;
  loadPage: (cursor: string) => Promise<ListPageResult<T>>;
  pageHref: (page: number) => string;
  storageKey: string;
  failedMessage: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const [pages, setPages] = useState(loadedPages);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const loadingRef = useRef(false);
  const nextCursorRef = useRef(initialNextCursor);
  const pagesRef = useRef(loadedPages);
  // The page keys its list on the server render, so a fresh read mounts a new
  // instance and unmounts this one (docs/DECISIONS.md, 021, 044). An answer
  // that arrives after that must not move the address.
  const alive = useRef(true);
  // The toaster outlives this list. Close its retry toast when the list goes,
  // or its stale `loadMore` would run on an unmounted component.
  const retryToastId = useRef<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const scrollKey = `list-scroll:${storageKey}`;
  // Every caller passes fresh closures. Keeping them in refs lets the
  // observer below be created once per cursor instead of reconnecting on every
  // state change, which would fire it again while the sentinel is in view.
  const loadPageRef = useRef(loadPage);
  const pageHrefRef = useRef(pageHref);
  useEffect(() => {
    loadPageRef.current = loadPage;
    pageHrefRef.current = pageHref;
  });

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
    const cursor = nextCursorRef.current;
    if (cursor === null || loadingRef.current) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const result = await loadPageRef.current(cursor);
      if (!alive.current) {
        return;
      }
      if (result.status !== "ok") {
        setFailed(true);
        retryToastId.current = retryToast(failedMessage, () => void loadMore());
        return;
      }
      setItems((current) => {
        const seen = new Set(current.map(({ id }) => id));
        return [...current, ...result.items.filter(({ id }) => !seen.has(id))];
      });
      nextCursorRef.current = result.nextCursor;
      setNextCursor(result.nextCursor);
      const nextPage = pagesRef.current + 1;
      pagesRef.current = nextPage;
      setPages(nextPage);
      window.history.replaceState(null, "", pageHrefRef.current(nextPage));
    } catch {
      if (!alive.current) {
        return;
      }
      // The error itself is never shown: it could hold private details.
      setFailed(true);
      retryToastId.current = retryToast(failedMessage, () => void loadMore());
    } finally {
      if (alive.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [failedMessage]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || nextCursor === null || failed) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        // Scrolling stops at the address's bound; « Voir plus » can still be
        // clicked, since the click is the reader's own choice.
        if (
          entries.some((entry) => entry.isIntersecting) &&
          pagesRef.current < largestPageNumber
        ) {
          void loadMore();
        }
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [failed, loadMore, nextCursor]);

  // The page count is in the address; the exact scroll position is kept here
  // as a fallback for a reload that dropped the preserved route.
  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem(scrollKey, String(window.scrollY));
      } catch {
        // Storage can be blocked: only the fallback is lost.
      }
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [scrollKey]);

  useEffect(() => {
    if (restored.current || loadedPages <= 1) {
      return;
    }
    restored.current = true;
    try {
      const stored = sessionStorage.getItem(scrollKey);
      sessionStorage.removeItem(scrollKey);
      const top = stored === null ? Number.NaN : Number(stored);
      if (Number.isFinite(top)) {
        window.scrollTo(0, top);
      }
    } catch {
      // Storage can be blocked: the list stays at the top.
    }
  }, [loadedPages, scrollKey]);

  return {
    items,
    pages,
    nextCursor,
    loading,
    failed,
    loadMore,
    sentinel,
  };
}

export type ListPages = ReturnType<typeof useListPages<{ id: string }>>;

// What every list adds under its rows: the skeleton of the next page, an
// inline error with « Réessayer », and a real « Voir plus » link that works
// without JavaScript. The visible link is also the sentinel.
export function ListMore({
  list,
  nextHref,
}: {
  list: {
    nextCursor: string | null;
    loading: boolean;
    failed: boolean;
    loadMore: () => void;
    sentinel: React.RefObject<HTMLDivElement | null>;
  };
  nextHref: string;
}) {
  return (
    <>
      {list.loading ? (
        <div className="grid gap-2" role="status">
          <span className="sr-only">Chargement de la suite…</span>
          {["one", "two"].map((key) => (
            <Skeleton key={key} className="h-16 w-full bg-secondary" />
          ))}
        </div>
      ) : null}

      {list.failed ? (
        <div
          role="alert"
          className="grid gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm"
        >
          <p>La suite de la liste n’a pas pu se charger.</p>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => list.loadMore()}
          >
            Réessayer
          </Button>
        </div>
      ) : null}

      {list.nextCursor === null ? null : (
        <div ref={list.sentinel} className="grid">
          <a
            href={nextHref}
            onClick={(event) => {
              event.preventDefault();
              list.loadMore();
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
