import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";

export type Crumb = { href: string; label: string };

// The trail on a Gestion page, under the side menu. The last entry is the page
// shown; the ones before it are links up the hierarchy (docs/DECISIONS.md, 055).
export function ManageBreadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  if (crumbs.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label="Fil d’Ariane"
      className="mb-2 hidden items-center gap-1 text-sm lg:flex"
    >
      <div className="flex flex-wrap items-center gap-1">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <span key={crumb.href} className="flex items-center gap-1">
              {index > 0 ? (
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
              ) : null}
              {last ? (
                <span aria-current="page" className="font-medium text-primary">
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
                >
                  {crumb.label}
                </Link>
              )}
            </span>
          );
        })}
      </div>
    </nav>
  );
}
