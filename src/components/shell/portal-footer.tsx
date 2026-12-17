import { HeartIcon } from "lucide-react";
import { io } from "next/cache";
import { currentParisYear } from "@/lib/core/dates";

// The author's public GitHub profile, kept in one place so every credit line
// points to the same address.
export const AUTHOR_URL = "https://github.com/FritzDev/";

// The club's credit line at the foot of every portal screen. It reads no
// session: the date is the only thing read, and it is read per request after
// io() so a prerendered shell never keeps last year's notice around New Year.
// The theme tokens keep it discreet, and the frame in src/app/globals.css keeps
// it clear of the phone's fixed bars and the Gestion side menu.
export async function PortalFooter() {
  await io();
  return <PortalFooterLine />;
}

// The line itself, separate so the component test can render it with a fixed
// clock.
export function PortalFooterLine() {
  const year = currentParisYear();

  return (
    <footer className="portal-footer text-xs text-muted-foreground">
      <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-center leading-5">
        <span aria-hidden="true">© {year} Etoile Gym · Fait avec</span>
        <span className="sr-only">
          Copyright {year} Etoile Gym. Fait avec amour par
        </span>
        <HeartIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 fill-destructive text-destructive"
        />
        <span aria-hidden="true">par</span>
        <a
          href={AUTHOR_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center rounded-md px-0.5 underline underline-offset-4 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          Fritz
        </a>
      </p>
    </footer>
  );
}
