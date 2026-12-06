import type { Metadata } from "next";
import { ACTIVATION_LINK_DAYS } from "@/lib/auth/activation-link";
import { AuthScreen } from "../auth-screen";
import { ActivateForm } from "./activate-form";

export const metadata: Metadata = {
  title: "Choisir un mot de passe",
  robots: { index: false },
};

// The server never sees the token: it is after "#" in the address. Opening this
// page therefore consumes nothing, even when a chat app previews the link.
export default function ActivatePage() {
  return (
    <AuthScreen
      heroTitle="Bienvenue."
      heroText="Un lien vous a été envoyé par le club. Choisissez votre mot de passe pour accéder à l’espace comité."
      mobileTitle="Bienvenue"
      mobileText="Choisissez votre mot de passe pour accéder à l’espace comité."
    >
      <ActivateForm expiryDays={ACTIVATION_LINK_DAYS} />
    </AuthScreen>
  );
}
