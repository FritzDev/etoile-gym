"use client";

import { cn } from "cn";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { RoundBackLink } from "@/components/round-back-link";
import { Button } from "@/components/ui/button";

type Tab = "info" | "tailles" | "archivage";

const tabs: { value: Tab; label: string }[] = [
  { value: "info", label: "Infos" },
  { value: "tailles", label: "Tailles" },
  { value: "archivage", label: "Archivage" },
];

// The edit screen of a costume: one page on a computer, three tabs on a phone
// (docs/DECISIONS.md, 055). The panels stay mounted while hidden, so what the
// admin typed survives a tab change. The one « Enregistrer » button is fixed at
// the bottom of a phone and sits in the header on a computer.
export function CostumeDetail({
  costumeModelId,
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
  costumeModelId: string;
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

  return (
    <div className="grid gap-4">
      <header className="flex items-start gap-3">
        <RoundBackLink href={from} label="Retour aux costumes" />
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-[19px] leading-tight font-bold break-words text-primary lg:text-[28px] lg:tracking-tight">
            {name}
          </h1>
          <p className="text-xs text-muted-foreground lg:text-sm">{meta}</p>
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          {archived ? null : (
            <Link
              href={`/portal/catalogue/${costumeModelId}`}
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
            className="h-13 w-full text-base lg:h-11 lg:w-auto lg:px-4 lg:text-sm"
          >
            Enregistrer
          </Button>
        </div>
      </header>

      {colours ? (
        <p className="text-sm text-muted-foreground">{colours}</p>
      ) : null}

      <div
        role="tablist"
        aria-label="Sections du costume"
        className="grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1 lg:hidden"
      >
        {tabs.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`costume-tab-${value}`}
            aria-selected={tab === value}
            aria-controls={`costume-panel-${value}`}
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
          id="costume-panel-info"
          aria-labelledby="costume-tab-info"
          className={cn("grid gap-4", tab !== "info" && "hidden lg:grid")}
        >
          {infos}
        </div>
        <div className="grid gap-4 lg:col-start-2 lg:row-start-1">
          <div
            role="tabpanel"
            id="costume-panel-tailles"
            aria-labelledby="costume-tab-tailles"
            className={cn("grid gap-4", tab !== "tailles" && "hidden lg:grid")}
          >
            {tailles}
          </div>
          <div
            role="tabpanel"
            id="costume-panel-archivage"
            aria-labelledby="costume-tab-archivage"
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
  );
}
