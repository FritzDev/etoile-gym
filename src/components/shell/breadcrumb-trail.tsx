"use client";

import { usePathname } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { manageBreadcrumb } from "@/lib/core/navigation";
import { ManageBreadcrumb } from "./manage-breadcrumb";

// Its own small boundary: it reads the address without holding the page's
// content (docs/DECISIONS.md, 055).
export function BreadcrumbTrail({ role }: { role: Role | null }) {
  const pathname = usePathname();
  if (role !== "ADMIN") {
    return null;
  }
  return <ManageBreadcrumb crumbs={manageBreadcrumb(pathname)} />;
}
