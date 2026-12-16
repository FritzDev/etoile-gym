import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { FlashToast } from "@/components/flash-toast";
import { Toaster } from "@/components/ui/toast";
import "./globals.css";

// The portal's type, served by the app: no request reaches an outside font host
// (docs/DECISIONS.md, 055).
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: { default: "Etoile Gym", template: "%s · Etoile Gym" },
  description: "Espace comité du club Etoile Gym",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={inter.variable}>
      <body>
        {children}
        <Toaster />
        <FlashToast />
      </body>
    </html>
  );
}
