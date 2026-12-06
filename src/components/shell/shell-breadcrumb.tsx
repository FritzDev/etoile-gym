"use client";

import { usePathname } from "next/navigation";
import { manageBreadcrumb } from "@/lib/core/navigation";
import { ManageBreadcrumb } from "./manage-breadcrumb";

// The Gestion trail on a computer. Its own small boundary: it reads the
// address without holding the page's content (docs/DECISIONS.md, 055).
export function ShellBreadcrumb() {
  const pathname = usePathname();
  return <ManageBreadcrumb crumbs={manageBreadcrumb(pathname)} />;
}
