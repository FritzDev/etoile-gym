import { expect, test } from "vitest";
import { navItemsFor, roleLabels } from "@/lib/navigation";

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
