"use client";

import { usePathname } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { manageBreadcrumb } from "@/lib/core/navigation";
import { ManageBreadcrumb } from "./manage-breadcrumb";
import { useManageCrumb } from "./manage-crumb";

// Its own small boundary: it reads the address without holding the page's
// content (docs/DECISIONS.md, 055).
export function BreadcrumbTrail({ role }: { role: Role | null }) {
  const pathname = usePathname();
  const detail = useManageCrumb();
  if (role !== "ADMIN") {
    return null;
  }
  const page = detail && detail.href === pathname ? detail.label : null;
  return <ManageBreadcrumb crumbs={manageBreadcrumb(pathname, page)} />;
}
