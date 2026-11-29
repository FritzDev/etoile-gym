import type { Metadata } from "next";
import { FlashToast } from "@/components/flash-toast";
import { Toaster } from "@/components/ui/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Etoile Gym", template: "%s · Etoile Gym" },
  description: "Espace comité du club Etoile Gym",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr">
      <body>
        {children}
        <Toaster />
        <FlashToast />
      </body>
    </html>
  );
}
