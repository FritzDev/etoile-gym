import type { Metadata } from "next";
import { ActivateForm } from "./activate-form";

export const metadata: Metadata = {
  title: "Choisir un mot de passe",
  robots: { index: false },
};

// The server never sees the token: it is after "#" in the address. Opening this
// page therefore consumes nothing, even when a chat app previews the link.
export default function ActivatePage() {
  return <ActivateForm />;
}
