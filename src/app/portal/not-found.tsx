import type { Metadata } from "next";
import { NotFoundScreen } from "@/components/not-found-screen";

// The not-found of the portal: the chrome is already around it, so the screen
// only says what happened and offers the way back (docs/DECISIONS.md, 055).
export const metadata: Metadata = {
  title: "Page introuvable",
};

export default function PortalNotFound() {
  return (
    <NotFoundScreen homeHref="/portal" catalogueHref="/portal/catalogue" />
  );
}
