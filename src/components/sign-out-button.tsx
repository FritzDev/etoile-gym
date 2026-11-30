"use client";

import { LogOutIcon } from "lucide-react";
import { useState } from "react";
import { flashOnNextPage } from "@/components/flash-toast";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { authClient } from "@/lib/auth/auth-client";

export function SignOutButton() {
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      const { error } = await authClient.signOut();
      if (!error) {
        flashOnNextPage("signed-out");
        // A full load drops every page the browser kept for this user, which
        // matters on a shared phone.
        window.location.assign("/sign-in");
        return;
      }
    } catch {
      // Offline, most likely: the same message applies.
    }
    setPending(false);
    toast.add({
      title: "La déconnexion a échoué. Réessayez.",
      type: "error",
    });
  }

  return (
    <Button
      variant="outline"
      className="h-11 shrink-0"
      disabled={pending}
      onClick={signOut}
    >
      <LogOutIcon aria-hidden="true" />
      {pending ? "Déconnexion…" : "Se déconnecter"}
    </Button>
  );
}
