import type { Role } from "../../generated/prisma/enums.ts";

// The portal's navigation. This module only decides what a menu shows: each
// page and action checks access itself (docs/DECISIONS.md, 024).
//
// The four coach tabs are the same for every role (docs/DECISIONS.md, 055).
// Gestion is not a tab: an admin finds it in the account menu, first.
const coachTabs = [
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
] as const satisfies readonly {
  href: string;
  label: string;
  roles: readonly Role[];
}[];

// What the account menu adds. Gestion is reached from here, for an admin only
// (docs/DECISIONS.md, 055).
const accountEntries = [
  {
    href: "/portal/manage",
    label: "Gestion du club",
    roles: ["ADMIN"],
  },
] as const satisfies readonly {
  href: string;
  label: string;
  roles: readonly Role[];
}[];

export type NavItem = { href: string; label: string };

// The user guide closes the account menu for every role: it is help, not a
// place to work (docs/DECISIONS.md, 055).
export const guideMenuItem: NavItem = {
  href: "/portal/guide",
  label: "Guide d’utilisation",
};

export function navItemsFor(role: Role): NavItem[] {
  return coachTabs
    .filter((tab) => (tab.roles as readonly Role[]).includes(role))
    .map(({ href, label }) => ({ href, label }));
}

export function accountMenuItemsFor(role: Role): NavItem[] {
  return accountEntries
    .filter((entry) => (entry.roles as readonly Role[]).includes(role))
    .map(({ href, label }) => ({ href, label }));
}

export const roleLabels: Record<Role, string> = {
  ADMIN: "Gestionnaire",
  COACH: "Coach",
};

// The Gestion side menu, in its three groups (docs/DECISIONS.md, 055).
export type ManageGroup = {
  title: string;
  items: NavItem[];
};

export const manageGroups: readonly ManageGroup[] = [
  {
    title: "Pilotage",
    items: [
      { href: "/portal/manage", label: "Tableau de bord" },
      {
        href: "/portal/manage/reservations",
        label: "Réservations",
      },
      {
        href: "/portal/manage/booking-window",
        label: "Période de réservation",
      },
      { href: "/portal/manage/losses", label: "Manquants ou abîmés" },
    ],
  },
  {
    title: "Catalogue",
    items: [
      { href: "/portal/manage/catalogue", label: "Articles" },
      { href: "/portal/manage/categories", label: "Catégories" },
      { href: "/portal/manage/colours", label: "Couleurs" },
    ],
  },
  {
    title: "Club",
    items: [
      { href: "/portal/manage/accounts", label: "Comptes" },
      { href: "/portal/manage/teams", label: "Équipes" },
    ],
  },
];

// The screens that carry the bottom tab bar on a phone. A focused screen (a
// detail, a form, a filter sheet) hides it and has a back button instead. The
// Gestion hub and its lists keep it, with no tab active (docs/DECISIONS.md, 055).
const tabScreens = new Set([
  "/portal",
  "/portal/catalogue",
  "/portal/basket",
  "/portal/reservations",
]);

const manageListScreens = new Set([
  "/portal/manage",
  "/portal/manage/reservations",
  "/portal/manage/catalogue",
  "/portal/manage/categories",
  "/portal/manage/accounts",
  "/portal/manage/teams",
  "/portal/manage/colours",
  "/portal/manage/booking-window",
  "/portal/manage/losses",
]);

export function isManagePath(pathname: string): boolean {
  return (
    pathname === "/portal/manage" || pathname.startsWith("/portal/manage/")
  );
}

function isTabScreen(pathname: string): boolean {
  return tabScreens.has(pathname);
}

export function showsTabBar(pathname: string): boolean {
  return isTabScreen(pathname) || manageListScreens.has(pathname);
}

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

// How a Gestion side-menu entry relates to the page shown. The hub only
// matches itself: on a sub-page its section would match too, and two entries
// would look and be announced as current (docs/DECISIONS.md, 055).
export function currentManageItem(
  pathname: string,
  href: string,
): "page" | "section" | null {
  return href === "/portal/manage"
    ? pathname === href
      ? "page"
      : null
    : currentNavItem(pathname, href);
}

// The trail a Gestion page shows under the side menu. The hub itself has none:
// it is the root of the trail. A detail page keeps its list's entry, then names
// itself last: only the page knows the name it shows, so it passes it here and
// its list stays a link (docs/DECISIONS.md, 061).
export function manageBreadcrumb(
  pathname: string,
  page: string | null = null,
): { href: string; label: string }[] {
  if (!isManagePath(pathname) || pathname === "/portal/manage") {
    return [];
  }
  const items = manageGroups.flatMap((group) => group.items);
  const item = items.find(
    (entry) => currentManageItem(pathname, entry.href) !== null,
  );
  return [
    { href: "/portal/manage", label: "Gestion" },
    ...(item ? [{ href: item.href, label: item.label }] : []),
    ...(page ? [{ href: pathname, label: page }] : []),
  ];
}
