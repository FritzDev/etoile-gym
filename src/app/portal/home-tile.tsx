import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

// One of the home screen's two tiles: a number and what it counts. The whole
// tile is the link, so its touch target is the card on a phone and the row on
// a computer (docs/design/redesign/README.md, "Principles").
export function HomeTile({
  name,
  href,
  icon: Icon,
  count,
  label,
  detail,
}: {
  name: "basket" | "reservations";
  href: string;
  icon: LucideIcon;
  count: ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <Link
      href={href}
      data-tile={name}
      className="flex min-h-11 flex-col gap-2.5 rounded-2xl border border-border bg-card p-4 text-primary transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:flex-row lg:items-center lg:gap-4 lg:px-5 lg:py-4"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-secondary lg:hidden">
        <Icon aria-hidden="true" className="size-[18px]" />
      </span>
      <span className="text-[26px] leading-none font-bold lg:text-[34px]">
        {count}
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span className="text-[13px] font-semibold lg:text-[15px]">
          {label}
        </span>
        <span className="hidden truncate text-[13px] text-muted-foreground lg:block">
          {detail}
        </span>
      </span>
    </Link>
  );
}
