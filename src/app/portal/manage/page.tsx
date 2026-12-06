import {
  CalendarClockIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  type LucideIcon,
  PackageXIcon,
  PaletteIcon,
  ShirtIcon,
  UsersIcon,
  UsersRoundIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Gestion" };

export default function ManagePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Manage />
    </Suspense>
  );
}

async function Manage() {
  await requireAccess("ADMIN");

  return (
    <div className="grid gap-3">
      <BackLink href="/portal" label="Accueil" />
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-semibold text-primary">
            Gestion
          </h1>
        </CardHeader>
        <CardContent className="grid gap-3">
          <ManageGroup title="Comptes et équipes">
            <ManageLink
              href="/portal/manage/accounts"
              icon={UsersIcon}
              title="Comptes"
              description="Coachs et gestionnaires : ajout, liens et désactivation."
            />
            <ManageLink
              href="/portal/manage/teams"
              icon={UsersRoundIcon}
              title="Équipes"
              description="Les équipes des coaches : création, renommage et désactivation."
            />
          </ManageGroup>

          <ManageGroup title="Catalogue et couleurs">
            <ManageLink
              href="/portal/manage/catalogue"
              icon={ShirtIcon}
              title="Catalogue"
              description="Costumes, tailles et quantités : ajout, modification et archivage."
            />
            <ManageLink
              href="/portal/manage/colours"
              icon={PaletteIcon}
              title="Couleurs"
              description="Les couleurs et leurs nuances : création, renommage et désactivation."
            />
          </ManageGroup>

          <ManageGroup title="Réservations">
            <ManageLink
              href="/portal/manage/booking-window"
              icon={CalendarClockIcon}
              title="Période de réservation"
              description="Quand les coaches peuvent réserver, et la fermeture immédiate."
            />
            <ManageLink
              href="/portal/manage/reservations"
              icon={ClipboardListIcon}
              title="Réservations"
              description="Trouver une équipe à la remise, marquer la sortie ou annuler."
            />
            <ManageLink
              href="/portal/manage/losses"
              icon={PackageXIcon}
              title="Manquants ou abîmés"
              description="Ce qui n’est pas revenu d’un retour, et a quitté le stock."
            />
          </ManageGroup>
        </CardContent>
      </Card>
    </div>
  );
}

// A titled group of the management screen. Native details/summary keeps every
// link usable before the page's scripts run, and tells assistive technology
// whether the group is expanded (docs/DECISIONS.md, 046).
function ManageGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-lg border" open>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-lg px-3 py-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <h2 className="min-w-0 flex-1 font-heading text-base font-semibold text-primary">
          {title}
        </h2>
        <ChevronDownIcon
          aria-hidden="true"
          className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="grid gap-1 border-t p-2">{children}</div>
    </details>
  );
}

function ManageLink({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-lg p-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-muted-foreground">{description}</span>
      </span>
      <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
    </Link>
  );
}
