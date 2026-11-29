"use client";

import { useEffect } from "react";
import { toast } from "@/components/ui/toast";

// Signing in or out reloads the whole page, so its toast is shown on arrival.
// Only the name of the message is stored.
const messages = {
  "signed-in": "Connexion réussie.",
  "signed-out": "Déconnexion réussie.",
  "password-set": "Mot de passe enregistré. Vous pouvez vous connecter.",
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
        toast.add({
          title: messages[stored as FlashMessage],
          type: "success",
        });
      }
    } catch {
      // Storage can be blocked.
    }
  }, []);
  return null;
}
