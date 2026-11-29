import { expect, test } from "vitest";
import { currentNavItem, navItemsFor, roleLabels } from "@/lib/navigation";

test("shows the admin area to admins only", () => {
  expect(navItemsFor("ADMIN")).toEqual([
    { href: "/portal", label: "Accueil" },
    { href: "/portal/manage", label: "Gestion" },
  ]);
  expect(navItemsFor("COACH")).toEqual([{ href: "/portal", label: "Accueil" }]);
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
