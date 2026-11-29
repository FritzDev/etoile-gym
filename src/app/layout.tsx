import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Etoile Gym",
  description: "Espace comité du club Etoile Gym",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
