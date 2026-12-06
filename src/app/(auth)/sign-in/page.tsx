import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { AuthScreen } from "../auth-screen";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Connexion" };

export default function SignInPage() {
  return (
    <>
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
      <AuthScreen
        heroTitle="Les costumes du gala, réservés en quelques gestes."
        heroText="Parcourez le catalogue, réservez pour vos équipes et suivez les sorties et les retours."
      >
        <SignInForm />
      </AuthScreen>
    </>
  );
}

async function RedirectIfSignedIn() {
  if (await getCurrentUser()) {
    redirect("/portal");
  }
  return null;
}
