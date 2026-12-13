"use client";

import { cn } from "cn";
import {
  CalendarDaysIcon,
  CircleHelpIcon,
  SettingsIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Role } from "@/generated/prisma/enums";
import {
  accountMenuItemsFor,
  guideMenuItem,
  type NavItem,
  roleLabels,
} from "@/lib/core/navigation";
import { initialsFor } from "@/lib/core/people";

export type AccountUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  teams: { id: string; name: string }[];
};

const icons: Record<string, typeof CalendarDaysIcon> = {
  "/portal/manage": SettingsIcon,
  "/portal/reservations": CalendarDaysIcon,
  [guideMenuItem.href]: CircleHelpIcon,
};

// The avatar that opens the account menu: a bottom sheet on a phone, a
// drop-down under the avatar on a computer. In the Gestion side menu the avatar
// sits at the bottom-left, so the menu opens beside it there. Base UI's dialog
// traps the focus, closes with Escape and returns it to the trigger
// (docs/DECISIONS.md, 055).
export function AccountMenu({
  user,
  className,
  placement = "top-bar",
}: {
  user: AccountUser;
  className?: string;
  placement?: "top-bar" | "sidebar";
}) {
  const entries: NavItem[] = [
    ...accountMenuItemsFor(user.role),
    { href: "/portal/reservations", label: "Mes réservations" },
    guideMenuItem,
  ];
  // A link chosen here also leaves the menu: the page behind must not stay
  // inert under its open dialog.
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        aria-label="Mon compte"
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          className,
        )}
      >
        {initialsFor(user.name)}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "inset-x-0 bottom-0 top-auto left-0 w-full max-w-none translate-x-0 translate-y-0 gap-5 rounded-b-none rounded-t-3xl p-5 sm:rounded-2xl sm:p-4",
          placement === "sidebar"
            ? "lg:right-auto lg:left-64 lg:bottom-6 lg:top-auto lg:w-80"
            : "sm:inset-x-auto sm:right-10 sm:bottom-auto sm:top-20 sm:w-[320px] sm:max-w-[calc(100%-2rem)]",
        )}
      >
        <DialogTitle className="sr-only">Mon compte</DialogTitle>
        <DialogDescription className="sr-only">
          Votre compte, vos équipes et les liens pour vous déconnecter.
        </DialogDescription>

        {/* A full touch target: the shared close button is 28 px (055). */}
        <DialogClose
          aria-label="Fermer"
          className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <XIcon aria-hidden="true" className="size-[18px]" />
        </DialogClose>

        <div className="flex items-center gap-3 pr-8">
          <span
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground"
          >
            {initialsFor(user.name)}
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-base font-bold break-words">{user.name}</span>
            <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{roleLabels[user.role]}</span>
              <span aria-hidden="true">·</span>
              <span className="break-all">{user.email}</span>
            </span>
          </span>
        </div>

        <div className="grid gap-2">
          <span className="text-xs font-semibold text-muted-foreground">
            Coach pour
          </span>
          {user.teams.length === 0 ? (
            <span className="text-sm text-muted-foreground">Aucune équipe</span>
          ) : (
            <span className="flex flex-wrap gap-1.5">
              {user.teams.map((team) => (
                <span
                  key={team.id}
                  className="rounded-lg border border-border bg-muted px-3 py-1.5 text-sm"
                >
                  {team.name}
                </span>
              ))}
            </span>
          )}
        </div>

        <nav
          aria-label="Compte"
          className="overflow-hidden rounded-2xl border border-border bg-muted"
        >
          {entries.map((entry) => {
            const Icon = icons[entry.href] ?? CalendarDaysIcon;
            return (
              <Link
                key={entry.href}
                href={entry.href}
                onClick={() => setOpen(false)}
                className="flex min-h-13 items-center gap-3 border-b border-border px-3.5 text-sm font-medium text-foreground last:border-b-0 hover:bg-secondary"
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" />
                <span className="flex-1">{entry.label}</span>
              </Link>
            );
          })}
          <SignOutButton className="w-full justify-start rounded-none border-0 bg-transparent px-3.5 text-status-danger-foreground hover:bg-status-danger" />
        </nav>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Pour changer votre nom, votre adresse e-mail ou votre mot de passe,
          demandez à un gestionnaire du club : il vous enverra un lien.
        </p>
      </DialogContent>
    </Dialog>
  );
}
