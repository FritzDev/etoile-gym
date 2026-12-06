import type { Metadata } from "next";
import { NotFoundScreen } from "@/components/not-found-screen";

export const metadata: Metadata = {
  title: "Page introuvable",
};

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted p-4">
      <NotFoundScreen homeHref="/" catalogueHref="/portal/catalogue" logo />
    </main>
  );
}
