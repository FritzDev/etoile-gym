"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";
import { flashOnNextPage } from "@/components/flash-toast";
import { FormError } from "@/components/form-message";
import { PasswordField } from "@/components/password-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { useHydrated } from "@/components/use-hydrated";
import { authClient } from "@/lib/auth/auth-client";
import {
  newPasswordSchema,
  PASSWORD_MIN_LENGTH,
} from "@/lib/auth/auth-schemas";
import { invalidLinkMessage } from "@/lib/auth/messages";
import { activateAccount } from "./actions";

const failedMessage = "Le mot de passe n’a pas été enregistré. Réessayez.";
const sessionOpenMessage =
  "Mot de passe enregistré, mais la session ouverte sur cet appareil n’a pas pu être fermée. Si un autre compte est connecté, déconnectez-le.";

type State = {
  passwordError?: string;
  formError?: string;
  linkRefused?: boolean;
  sessionStillOpen?: boolean;
};

export function ActivateForm() {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<State>({});
  const [linksOpened, setLinksOpened] = useState(0);

  // Opening another link in the same tab only changes what is after "#": the
  // page is not loaded again. Start over, with an empty form: on a shared phone,
  // the next link may belong to someone else.
  useEffect(() => {
    const reset = () => {
      setPending(false);
      setState({});
      setLinksOpened((count) => count + 1);
    };
    window.addEventListener("hashchange", reset);
    return () => window.removeEventListener("hashchange", reset);
  }, []);

  function fail(next: State, message: string) {
    setPending(false);
    setState(next);
    toast.add({ title: message, type: "error" });
  }

  async function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    const parsed = newPasswordSchema.safeParse(password);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? failedMessage;
      setState({ passwordError: message });
      toast.add({ title: message, type: "error" });
      return;
    }

    setPending(true);
    setState({});
    // Read on submit only. It is never stored, logged or put in a query string.
    const token = window.location.hash.slice(1);
    try {
      const result = await activateAccount({ token, password: parsed.data });
      if (result.status === "invalid-link") {
        fail({ linkRefused: true }, invalidLinkMessage);
        return;
      }
      if (result.status === "invalid-password") {
        fail({ passwordError: result.message }, result.message);
        return;
      }
      if (result.status === "failed") {
        fail({ formError: failedMessage }, failedMessage);
        return;
      }
    } catch {
      fail({ formError: failedMessage }, failedMessage);
      return;
    }

    // On a shared phone, someone else may still be signed in. The client does
    // not throw when the server refuses: it returns the error.
    const signedOut = await authClient.signOut().then(
      ({ error }) => !error,
      () => false,
    );
    if (!signedOut) {
      // Said here and left on screen: the sign-in page would send a signed-in
      // phone to the portal at once, and the message would be lost.
      setState({ sessionStillOpen: true });
      toast.add({ title: sessionOpenMessage, type: "warning" });
      return;
    }
    flashOnNextPage("password-set");
    // replace(): the used link does not stay in the history.
    window.location.replace("/sign-in");
  }

  if (state.sessionStillOpen) {
    return (
      <>
        <CardHeader>
          <h1 className="text-center font-heading text-lg font-semibold">
            Mot de passe enregistré
          </h1>
        </CardHeader>
        <CardContent className="grid gap-4">
          <FormError message={sessionOpenMessage} />
          {/* A full load: it shows whoever is still signed in. */}
          <a href="/" className={buttonVariants({ className: "h-11 w-full" })}>
            Continuer
          </a>
        </CardContent>
      </>
    );
  }

  if (state.linkRefused) {
    return (
      <>
        <CardHeader>
          <h1 className="text-center font-heading text-lg font-semibold">
            Lien non valable
          </h1>
        </CardHeader>
        <CardContent className="grid gap-4">
          <FormError message={invalidLinkMessage} />
          <Link
            href="/sign-in"
            className={buttonVariants({ className: "h-11 w-full" })}
          >
            Aller à la connexion
          </Link>
        </CardContent>
      </>
    );
  }

  return (
    <>
      <CardHeader>
        <h1 className="text-center font-heading text-lg font-semibold">
          Choisir un mot de passe
        </h1>
      </CardHeader>
      <CardContent>
        <form
          // A new form for each link, with nothing typed or shown in it.
          key={linksOpened}
          method="post"
          noValidate
          onSubmit={activate}
          className="grid gap-4"
        >
          <FormError message={state.formError} />
          <PasswordField
            id="password"
            name="password"
            label="Nouveau mot de passe"
            autoComplete="new-password"
            hint={`Au moins ${PASSWORD_MIN_LENGTH} caractères.`}
            error={state.passwordError}
          />
          <Button
            type="submit"
            className="h-11 w-full"
            disabled={!hydrated || pending}
          >
            {pending ? "Enregistrement…" : "Enregistrer le mot de passe"}
          </Button>
        </form>
      </CardContent>
    </>
  );
}
