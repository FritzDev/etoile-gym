import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";

// The round back button of a focused account screen on a phone
// (docs/design/redesign/mock/AccountsMobile.dc.html). The label is the screen
// it goes up to, also when only the icon is drawn; the computer shows the
// Gestion trail instead.
export function AccountBackLink({
  href,
  label,
}: {
  href: string;
  label: string;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ArrowLeftIcon aria-hidden="true" className="size-5" />
    </Link>
  );
}
