import { expect, test } from "vitest";
import { currentNavItem, navItemsFor, roleLabels } from "@/lib/core/navigation";

test("shows the catalogue, the basket and the reservations to every account, and the admin area to admins only", () => {
  expect(navItemsFor("ADMIN")).toEqual([
    { href: "/portal", label: "Accueil" },
    { href: "/portal/catalogue", label: "Catalogue" },
    { href: "/portal/basket", label: "Panier" },
    { href: "/portal/reservations", label: "Réservations" },
    { href: "/portal/manage", label: "Gestion" },
    { href: "/portal/manage/teams", label: "Équipes" },
    { href: "/portal/manage/colours", label: "Couleurs" },
  ]);
  expect(navItemsFor("COACH")).toEqual([
    { href: "/portal", label: "Accueil" },
    { href: "/portal/catalogue", label: "Catalogue" },
    { href: "/portal/basket", label: "Panier" },
    { href: "/portal/reservations", label: "Réservations" },
  ]);
});

test("names the roles in French", () => {
  expect(roleLabels).toEqual({ ADMIN: "Gestionnaire", COACH: "Coach" });
});

test.each([
  ["/portal", "/portal", "page"],
  ["/portal/manage", "/portal/manage", "page"],
  ["/portal/manage/accounts", "/portal/manage", "section"],
  ["/portal/manage/accounts", "/portal", null],
  ["/portal/managers", "/portal/manage", null],
  ["/portal", "/portal/manage", null],
] as const)(
  "on %s, the entry %s is current: %s",
  (pathname, href, expected) => {
    expect(currentNavItem(pathname, href)).toBe(expected);
  },
);
