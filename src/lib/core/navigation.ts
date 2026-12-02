import type { Role } from "../../generated/prisma/enums.ts";

// The portal's apps. A new app adds an entry here with the roles that see it.
// This only decides what the menu shows: each page checks access itself.
const portalApps = [
  { href: "/portal", label: "Accueil", roles: ["ADMIN", "COACH"] },
  {
    href: "/portal/catalogue",
    label: "Catalogue",
    roles: ["ADMIN", "COACH"],
  },
  { href: "/portal/basket", label: "Panier", roles: ["ADMIN", "COACH"] },
  {
    href: "/portal/reservations",
    label: "Réservations",
    roles: ["ADMIN", "COACH"],
  },
  { href: "/portal/manage", label: "Gestion", roles: ["ADMIN"] },
  {
    href: "/portal/manage/teams",
    label: "Équipes",
    roles: ["ADMIN"],
  },
  {
    href: "/portal/manage/colours",
    label: "Couleurs",
    roles: ["ADMIN"],
  },
] as const satisfies readonly {
  href: string;
  label: string;
  roles: readonly Role[];
}[];

export type NavItem = { href: string; label: string };

export function navItemsFor(role: Role): NavItem[] {
  return portalApps
    .filter((app) => (app.roles as readonly Role[]).includes(role))
    .map(({ href, label }) => ({ href, label }));
}

export const roleLabels: Record<Role, string> = {
  ADMIN: "Gestionnaire",
  COACH: "Coach",
};

// How a menu entry relates to the page shown: that page itself, one under it,
// or neither. Every page is under the home page, so it only matches itself.
export function currentNavItem(
  pathname: string,
  href: string,
): "page" | "section" | null {
  if (pathname === href) {
    return "page";
  }
  return href !== "/portal" && pathname.startsWith(`${href}/`)
    ? "section"
    : null;
}
