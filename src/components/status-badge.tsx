import { cn } from "cn";
import type { ReactNode } from "react";
import { type StatusTone, statusToneClasses } from "@/lib/core/status-tones";

// A status label, in the pastel tone its value maps to
// (src/lib/core/status-tones.ts). The text always names the status.
export function StatusBadge({
  tone,
  children,
  className,
}: {
  tone: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-block shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold",
        statusToneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
