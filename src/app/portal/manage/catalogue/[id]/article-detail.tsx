"use client";

import { cn } from "cn";
import Link from "next/link";
import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Button } from "@/components/ui/button";

type Tab = "info" | "tailles" | "archivage";

const tabs: { value: Tab; label: string }[] = [
  { value: "info", label: "Infos" },
  { value: "tailles", label: "Tailles" },
  { value: "archivage", label: "Archivage" },
];

type SaveControls = {
  setPending: (pending: boolean) => void;
  setHydrated: (hydrated: boolean) => void;
  // A failed save puts the Infos tab forward: its fields carry the errors.
  showErrors: () => void;
};

const SaveControlsContext = createContext<SaveControls | null>(null);

// The edit form owns the saving state, but the screen owns the only
// « Enregistrer » button: the form publishes its state here so the button waits
// for hydration, ignores a second tap, and reveals the Infos tab on an error.
export function useSaveControls() {
  return useContext(SaveControlsContext);
}

// The edit screen of an article: one page on a computer, three tabs on a phone
// (docs/DECISIONS.md, 055). The panels stay mounted while hidden, so what the
// admin typed survives a tab change. The one « Enregistrer » button is fixed at
// the bottom of a phone and sits in the header on a computer.
export function ArticleDetail({
  articleModelId,
  name,
  meta,
  colours,
  archived,
  from,
  saveFormId,
  infos,
  tailles,
  archivage,
}: {
  articleModelId: string;
  name: string;
  meta: string;
  // The exact summary the screens and their tests read, or null.
  colours: string | null;
  archived: boolean;
  from: string;
  saveFormId: string;
  infos: ReactNode;
  tailles: ReactNode;
  archivage: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>("info");
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const controls = useMemo<SaveControls>(
    () => ({
      setPending: setSaving,
      setHydrated,
      showErrors: () => setTab("info"),
    }),
    [],
  );

  // The tabs pattern: one tab is in the tab order, and the arrow keys, Home and
  // End move both the selection and the focus.
  function onTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const last = tabs.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowRight":
        next = index === last ? 0 : index + 1;
        break;
      case "ArrowLeft":
        next = index === 0 ? last : index - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    setTab(tabs[next].value);
    tabRefs.current[next]?.focus();
  }

  return (
    <SaveControlsContext.Provider value={controls}>
      <div className="grid gap-4">
        <header className="flex items-start gap-3">
          <RoundBackLink href={from} label="Retour aux articles" />
          <div className="min-w-0 flex-1">
            <h1 className="font-heading text-[19px] leading-tight font-bold break-words text-primary lg:text-[28px] lg:tracking-tight">
              {name}
            </h1>
            <p className="text-xs text-muted-foreground lg:text-sm">{meta}</p>
          </div>
          <div className="hidden items-center gap-2 lg:flex">
            {archived ? null : (
              <Link
                href={`/portal/catalogue/${articleModelId}`}
                className="inline-flex h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-primary hover:bg-muted"
              >
                Voir côté coach
              </Link>
            )}
          </div>
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:static lg:z-auto lg:border-0 lg:bg-transparent lg:p-0">
            <Button
              type="submit"
              form={saveFormId}
              disabled={!hydrated || saving}
              className="h-13 w-full text-base lg:h-11 lg:w-auto lg:px-4 lg:text-sm"
            >
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
        </header>

        {colours ? (
          <p className="text-sm text-muted-foreground">{colours}</p>
        ) : null}

        <div
          role="tablist"
          aria-label="Sections de l’article"
          className="grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1 lg:hidden"
        >
          {tabs.map(({ value, label }, index) => (
            <button
              key={value}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`article-tab-${value}`}
              aria-selected={tab === value}
              aria-controls={`article-panel-${value}`}
              tabIndex={tab === value ? 0 : -1}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              onClick={() => setTab(value)}
              className={cn(
                "min-h-11 rounded-lg text-sm",
                tab === value
                  ? "bg-card font-semibold text-primary shadow-sm"
                  : "font-medium text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="lg:grid lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start lg:gap-6">
          <div
            role="tabpanel"
            id="article-panel-info"
            aria-labelledby="article-tab-info"
            className={cn("grid gap-4", tab !== "info" && "hidden lg:grid")}
          >
            {infos}
          </div>
          <div className="grid gap-4 lg:col-start-2 lg:row-start-1">
            <div
              role="tabpanel"
              id="article-panel-tailles"
              aria-labelledby="article-tab-tailles"
              className={cn(
                "grid gap-4",
                tab !== "tailles" && "hidden lg:grid",
              )}
            >
              {tailles}
            </div>
            <div
              role="tabpanel"
              id="article-panel-archivage"
              aria-labelledby="article-tab-archivage"
              className={cn(
                "grid gap-4",
                tab !== "archivage" && "hidden lg:grid",
              )}
            >
              {archivage}
            </div>
          </div>
        </div>
      </div>
    </SaveControlsContext.Provider>
  );
}
