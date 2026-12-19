import { expect, test } from "vitest";
import {
  accountMenuItemsFor,
  currentManageItem,
  currentNavItem,
  guideMenuItem,
  isManagePath,
  manageBreadcrumb,
  manageGroups,
  navItemsFor,
  roleLabels,
  showsTabBar,
} from "@/lib/core/navigation";

const coachTabs = [
  { href: "/portal", label: "Accueil" },
  { href: "/portal/catalogue", label: "Catalogue" },
  { href: "/portal/basket", label: "Panier" },
  { href: "/portal/reservations", label: "Réservations" },
];

test("shows the same four tabs to every account", () => {
  expect(navItemsFor("ADMIN")).toEqual(coachTabs);
  expect(navItemsFor("COACH")).toEqual(coachTabs);
});

test("gives Gestion to an admin only, as the account menu's first entry", () => {
  expect(accountMenuItemsFor("ADMIN")).toEqual([
    { href: "/portal/manage", label: "Gestion du club" },
  ]);
  expect(accountMenuItemsFor("COACH")).toEqual([]);
});

test("points the account menu's guide entry at the guide page", () => {
  expect(guideMenuItem).toEqual({
    href: "/portal/guide",
    label: "Guide d’utilisation",
  });
});

test("names the roles in French", () => {
  expect(roleLabels).toEqual({ ADMIN: "Gestionnaire", COACH: "Coach" });
});

test("groups the Gestion side menu into three sections", () => {
  expect(manageGroups.map((group) => group.title)).toEqual([
    "Pilotage",
    "Catalogue",
    "Club",
  ]);
  expect(
    manageGroups.flatMap((group) => group.items.map((item) => item.href)),
  ).toEqual([
    "/portal/manage",
    "/portal/manage/reservations",
    "/portal/manage/booking-window",
    "/portal/manage/losses",
    "/portal/manage/catalogue",
    "/portal/manage/categories",
    "/portal/manage/colours",
    "/portal/manage/accounts",
    "/portal/manage/teams",
  ]);
});

test.each([
  ["/portal", true],
  ["/portal/catalogue", true],
  ["/portal/basket", true],
  ["/portal/reservations", true],
  ["/portal/manage", true],
  ["/portal/manage/accounts", true],
  ["/portal/manage/booking-window", true],
  ["/portal/catalogue/123", false],
  ["/portal/manage/accounts/123", false],
  ["/portal/manage/accounts/new", false],
  ["/portal/manage/catalogue/new", false],
  ["/portal/manage/colours/new", false],
  ["/portal/manage/categories", true],
  ["/portal/manage/categories/new", false],
  ["/portal/manage/categories/123", false],
  ["/portal/manage/teams/new", false],
  ["/portal/manage/teams/123", false],
  ["/sign-in", false],
] as const)("on %s the phone tab bar shows: %s", (pathname, expected) => {
  expect(showsTabBar(pathname)).toBe(expected);
});

test.each([
  ["/portal/manage", true],
  ["/portal/manage/accounts", true],
  ["/portal/manage/accounts/123", true],
  ["/portal", false],
  ["/portal/cataloguemanage", false],
  ["/portal/managers", false],
] as const)("on %s the Gestion layout applies: %s", (pathname, expected) => {
  expect(isManagePath(pathname)).toBe(expected);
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

test.each([
  ["/portal/manage", "/portal/manage", "page"],
  ["/portal/manage", "/portal/manage/accounts", null],
  ["/portal/manage/accounts", "/portal/manage", null],
  ["/portal/manage/accounts", "/portal/manage/accounts", "page"],
  ["/portal/manage/accounts/123", "/portal/manage/accounts", "section"],
  ["/portal/manage/accounts/123", "/portal/manage", null],
] as const)(
  "on %s, the Gestion entry %s is current: %s",
  (pathname, href, expected) => {
    expect(currentManageItem(pathname, href)).toBe(expected);
  },
);

test.each([
  ["/portal/manage", []],
  [
    "/portal/manage/accounts",
    [
      { href: "/portal/manage", label: "Gestion" },
      { href: "/portal/manage/accounts", label: "Comptes" },
    ],
  ],
  [
    "/portal/manage/accounts/123",
    [
      { href: "/portal/manage", label: "Gestion" },
      { href: "/portal/manage/accounts", label: "Comptes" },
    ],
  ],
  [
    "/portal/manage/catalogue/new",
    [
      { href: "/portal/manage", label: "Gestion" },
      { href: "/portal/manage/catalogue", label: "Articles" },
    ],
  ],
  [
    "/portal/manage/colours/new",
    [
      { href: "/portal/manage", label: "Gestion" },
      { href: "/portal/manage/colours", label: "Couleurs" },
    ],
  ],
  [
    "/portal/manage/teams/new",
    [
      { href: "/portal/manage", label: "Gestion" },
      { href: "/portal/manage/teams", label: "Équipes" },
    ],
  ],
  [
    "/portal/manage/categories/new",
    [
      { href: "/portal/manage", label: "Gestion" },
      { href: "/portal/manage/categories", label: "Catégories" },
    ],
  ],
  [
    "/portal/manage/categories/123",
    [
      { href: "/portal/manage", label: "Gestion" },
      { href: "/portal/manage/categories", label: "Catégories" },
    ],
  ],
  ["/portal/catalogue", []],
] as const)("on %s the Gestion breadcrumb is %j", (pathname, expected) => {
  expect(manageBreadcrumb(pathname)).toEqual(expected);
});

test("a Gestion detail page names itself after its list", () => {
  expect(
    manageBreadcrumb("/portal/manage/catalogue/123", "Justaucorps"),
  ).toEqual([
    { href: "/portal/manage", label: "Gestion" },
    { href: "/portal/manage/catalogue", label: "Articles" },
    { href: "/portal/manage/catalogue/123", label: "Justaucorps" },
  ]);
});

test("the Gestion hub shows no trail, even when a page names itself", () => {
  expect(manageBreadcrumb("/portal/manage", "Gestion")).toEqual([]);
});
