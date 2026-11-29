"use client";

import { useEffect } from "react";
import { toast } from "@/components/ui/toast";

// Signing in or out reloads the whole page, so its toast is shown on arrival.
// Only the name of the message is stored.
const messages = {
  "signed-in": { title: "Connexion réussie.", type: "success" },
  "signed-out": { title: "Déconnexion réussie.", type: "success" },
  "password-set": {
    title: "Mot de passe enregistré. Vous pouvez vous connecter.",
    type: "success",
  },
  "own-account-changed": {
    title: "Compte enregistré. Reconnectez-vous.",
    type: "success",
  },
  "own-account-deactivated": {
    title: "Votre compte est désactivé.",
    type: "success",
  },
  "session-ended": {
    title: "Votre session a pris fin. Reconnectez-vous.",
    type: "warning",
  },
  "admin-access-lost": {
    title: "Vous n’avez plus accès à la gestion.",
    type: "warning",
  },
} as const;

export type FlashMessage = keyof typeof messages;

const storageKey = "flash";

export function flashOnNextPage(message: FlashMessage) {
  try {
    sessionStorage.setItem(storageKey, message);
  } catch {
    // Storage can be blocked: only the toast is lost.
  }
}

// Rendered after <Toaster>, whose effects must run first.
export function FlashToast() {
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (stored && Object.hasOwn(messages, stored)) {
        sessionStorage.removeItem(storageKey);
        toast.add({ ...messages[stored as FlashMessage] });
      }
    } catch {
      // Storage can be blocked.
    }
  }, []);
  return null;
}
