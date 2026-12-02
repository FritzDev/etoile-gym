import { cn } from "cn";
import { InfoIcon, TriangleAlertIcon } from "lucide-react";
import type * as React from "react";

export type HintTone = "info" | "warning";

// One style for every explanatory notice (docs/DECISIONS.md, 037): an icon, a
// tinted background and a border taken from the theme tokens. The text is
// always visible and announced, never a tooltip that a finger cannot reveal.
export function Hint({
  tone = "info",
  title,
  className,
  children,
}: {
  tone?: HintTone;
  title?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const Icon = tone === "warning" ? TriangleAlertIcon : InfoIcon;

  return (
    <div
      role="note"
      data-slot="hint"
      data-tone={tone}
      className={cn(
        "flex items-start gap-3 rounded-lg border p-3 text-sm text-foreground",
        tone === "warning"
          ? "border-destructive/40 bg-destructive/5"
          : "border-border bg-secondary",
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "mt-0.5 size-5 shrink-0",
          tone === "warning" ? "text-destructive" : "text-primary",
        )}
      />
      <div className="grid min-w-0 gap-0.5">
        {title ? <p className="font-medium">{title}</p> : null}
        <div className="break-words">{children}</div>
      </div>
    </div>
  );
}
