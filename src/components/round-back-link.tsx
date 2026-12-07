import { cn } from "cn";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";

// The round back button of a focused screen (docs/DECISIONS.md, 055): it goes
// up the hierarchy, never back in the browser's history. Its accessible name
// says where it leads, since the button carries no visible text.
export function RoundBackLink({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <ArrowLeftIcon aria-hidden="true" className="size-5" />
    </Link>
  );
}
