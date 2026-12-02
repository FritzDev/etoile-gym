import {
  CalendarClockIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  PackageXIcon,
  PaletteIcon,
  ShirtIcon,
  UsersIcon,
  UsersRoundIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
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
    <Card>
      <CardHeader>
        <h1 className="font-heading text-xl font-semibold text-primary">
          Gestion
        </h1>
      </CardHeader>
      <CardContent className="grid gap-2">
        <Link
          href="/portal/manage/accounts"
          className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
        >
          <UsersIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Comptes</span>
            <span className="block text-muted-foreground">
              Coachs et gestionnaires : ajout, liens et désactivation.
            </span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
        </Link>
        <Link
          href="/portal/manage/teams"
          className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
        >
          <UsersRoundIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Équipes</span>
            <span className="block text-muted-foreground">
              Les équipes des coaches : création, renommage et désactivation.
            </span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
        </Link>
        <Link
          href="/portal/manage/colours"
          className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
        >
          <PaletteIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Couleurs</span>
            <span className="block text-muted-foreground">
              Les couleurs et leurs nuances : création, renommage et
              désactivation.
            </span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
        </Link>
        <Link
          href="/portal/manage/catalogue"
          className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
        >
          <ShirtIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Catalogue</span>
            <span className="block text-muted-foreground">
              Costumes, tailles et quantités : ajout, modification et archivage.
            </span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
        </Link>
        <Link
          href="/portal/manage/booking-window"
          className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
        >
          <CalendarClockIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Période de réservation</span>
            <span className="block text-muted-foreground">
              Quand les coaches peuvent réserver, et la fermeture immédiate.
            </span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
        </Link>
        <Link
          href="/portal/manage/reservations"
          className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
        >
          <ClipboardListIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Réservations</span>
            <span className="block text-muted-foreground">
              Trouver une équipe à la remise, marquer la sortie ou annuler.
            </span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
        </Link>
        <Link
          href="/portal/manage/losses"
          className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted"
        >
          <PackageXIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Manquants ou abîmés</span>
            <span className="block text-muted-foreground">
              Ce qui n’est pas revenu d’un retour, et a quitté le stock.
            </span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      </CardContent>
    </Card>
  );
}
